import fcntl
import gzip
import logging
import os
import shutil
import time
import zlib
from collections import deque
from contextlib import ExitStack, contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import BinaryIO
from uuid import uuid4

from django.conf import settings

logger = logging.getLogger(__name__)
LEGACY_WRITER_GRACE_SECONDS = 60 * 60


def backup_directory() -> Path:
    # Share the existing persistent volume with the worker, outside every
    # directory published by nginx. Only the application user can enter it.
    directory = Path(settings.DEPOSITORY_DIR).parent / 'private-backups'
    directory.mkdir(mode=0o700, exist_ok=True)
    if directory.is_symlink() or directory.stat().st_mode & 0o077:
        raise PermissionError(
            f'Backup directory {directory.absolute()} must not be a symlink or '
            'grant group or other access (use mode 0700).'
        )
    return directory


def backup_path() -> Path:
    filename = f'{settings.DATABASE_NAME}.sql.gz'
    if Path(filename).name != filename:
        raise ValueError('Invalid database name')
    return backup_directory() / filename


@contextmanager
def publication_lock(directory: Path):
    """Serialize publication by web processes and workers sharing this volume."""
    fd = os.open(directory, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def _identity(stat: os.stat_result) -> tuple[int, ...]:
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


# Cache only the identities of verified files, never the open descriptors.
_verified = deque(maxlen=32)


def _complete_archive(archive: BinaryIO) -> bool:
    identity = _identity(os.fstat(archive.fileno()))
    if identity in _verified:
        return True
    tail = b''
    try:
        # Read through EOF for gzip's checksum, retaining only the SQL footer.
        with gzip.GzipFile(fileobj=archive, mode='rb') as contents:
            while chunk := contents.read(1024 * 1024):
                tail = (tail + chunk)[-65536:]
    except (EOFError, gzip.BadGzipFile, zlib.error):
        return False
    finally:
        archive.seek(0)
    if identity != _identity(os.fstat(archive.fileno())):
        return False
    if not any(b'-- Dump completed' in line for line in tail.splitlines()[-5:]):
        return False
    _verified.append(identity)
    return True


def _complete_file(path: Path) -> bool:
    with path.open('rb') as archive:
        return _complete_archive(archive)


def _move_legacy_backup(source: Path, target: Path) -> None:
    # An old worker keeps the raw dump until it finishes compression. Leave
    # recent work alone behind the nginx deny rule and retry on the next read.
    raw = source.with_suffix('') if source.suffix == '.gz' else source
    if raw.is_file():
        compressed = raw.with_suffix('.sql.gz')
        last_write = raw.stat().st_mtime
        if compressed.is_file():
            last_write = max(last_write, compressed.stat().st_mtime)
        if time.time() - last_write < LEGACY_WRITER_GRACE_SECONDS:
            return

    # Never publish a hard link to a legacy writer's open file. A snapshot
    # also works when the depository is mounted on a different filesystem.
    before = _identity(source.stat())
    with TemporaryDirectory(dir=target.parent) as workspace:
        staged = Path(workspace) / source.name
        shutil.copy2(source, staged)
        complete = source.suffix == '.gz' and _complete_file(staged)
        if before != _identity(source.stat()):
            return
        if not complete:
            target = target.with_name(f'{uuid4()}-{source.name}.incomplete')
        elif target.exists():
            alternate = target.with_name(f'{uuid4()}-{source.name}')
            if (
                target.stat().st_mtime_ns > staged.stat().st_mtime_ns
                and _complete_file(target)
            ):
                target = alternate
            else:
                os.link(target, alternate)
        os.replace(staged, target)
        source.unlink()


def _migrate(source: Path) -> None:
    if source.is_symlink() or not source.is_file():
        return
    directory = backup_directory()
    with publication_lock(directory):
        if source.is_file() and not source.is_symlink():
            _move_legacy_backup(source, directory / source.name)


def migrate_legacy_backups() -> None:
    """Retire old dumps for all databases sharing this depository on startup."""
    depository = Path(settings.DEPOSITORY_DIR)
    if not depository.is_dir():
        return
    for source in depository.iterdir():
        if source.name.endswith(('.sql', '.sql.gz')):
            try:
                _migrate(source)
            except OSError:
                logger.exception('Could not migrate %s. Keep static access blocked and retry.', source)


def open_backup(task=None) -> BinaryIO | None:
    """Return the validated open file. The caller owns the handle."""
    try:
        path = backup_path()
        legacy = Path(settings.DEPOSITORY_DIR) / path.name
        if task is not None and task.get('path') not in (str(path), str(legacy)):
            return None
        for source in (legacy.with_suffix(''), legacy):
            try:
                _migrate(source)
            except OSError:
                logger.exception('Could not migrate %s. Keep static access blocked and retry.', source)
        if task is not None and task.get('path') == str(legacy) and legacy.exists():
            return None
        with ExitStack() as files:
            archive = files.enter_context(path.open('rb'))
            stat = os.fstat(archive.fileno())
            if task is not None and (
                task.get('size', stat.st_size) != stat.st_size
                or task.get('mtime_ns', stat.st_mtime_ns) != stat.st_mtime_ns
            ):
                return None
            if _complete_archive(archive):
                files.pop_all()
                return archive
    except FileNotFoundError:
        return None
    except OSError:
        logger.exception('Could not prepare the database backup for download')
    return None
