import fcntl
import gzip
import logging
import os
import shutil
import time
import zlib
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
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


def _identity(path: Path):
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


@lru_cache(maxsize=32)
def _complete_archive(path: Path, identity: tuple) -> bool:
    # Read through EOF for gzip's checksum, retaining only the SQL footer.
    # The identity in the cache key changes when a file is replaced or modified.
    tail = b''
    try:
        with gzip.open(path, 'rb') as archive:
            while chunk := archive.read(1024 * 1024):
                tail = (tail + chunk)[-65536:]
    except (EOFError, gzip.BadGzipFile, zlib.error):
        return False
    return any(b'-- Dump completed' in line for line in tail.splitlines()[-5:])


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
    before = _identity(source)
    with TemporaryDirectory(dir=target.parent) as workspace:
        staged = Path(workspace) / source.name
        shutil.copy2(source, staged)
        complete = source.suffix == '.gz' and _complete_archive(staged, _identity(staged))
        if before != _identity(source):
            return
        if not complete:
            target = target.with_name(f'{uuid4()}-{source.name}.incomplete')
        elif target.exists():
            alternate = target.with_name(f'{uuid4()}-{source.name}')
            if (
                target.stat().st_mtime_ns > staged.stat().st_mtime_ns
                and _complete_archive(target, _identity(target))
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


def available_backup(task=None) -> Path | None:
    """Resolve the same complete private archive for status and both downloads."""
    try:
        path = backup_path()
        legacy = Path(settings.DEPOSITORY_DIR) / path.name
        if task is not None and task.get('path') not in (str(path), str(legacy)):
            return None
        _migrate(legacy.with_suffix(''))
        _migrate(legacy)
        if task is not None and task.get('path') == str(legacy) and legacy.exists():
            return None
        identity = _identity(path)
        if task is not None:
            stat = path.stat()
            if task.get('size', stat.st_size) != stat.st_size:
                return None
            if task.get('mtime_ns', stat.st_mtime_ns) != stat.st_mtime_ns:
                return None
        if _complete_archive(path, identity) and identity == _identity(path):
            return path
    except FileNotFoundError:
        return None
    except OSError:
        logger.exception('Could not prepare the database backup for download')
    return None
