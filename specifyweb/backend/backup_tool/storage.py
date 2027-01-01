import fcntl
import gzip
import logging
import os
import shutil
import zlib
from collections import deque
from contextlib import ExitStack, contextmanager
from pathlib import Path
from stat import S_ISREG
from tempfile import TemporaryDirectory
from typing import BinaryIO
from uuid import uuid4

from django.conf import settings

logger = logging.getLogger(__name__)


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


def backup_filename() -> str:
    filename = f'{settings.DATABASE_NAME}.sql.gz'
    if Path(filename).name != filename:
        raise ValueError('Invalid database name')
    return filename


def backup_path() -> Path:
    return backup_directory() / backup_filename()


def legacy_path() -> Path:
    return Path(settings.DEPOSITORY_DIR) / backup_filename()


def _versions(path: Path) -> Path:
    return path.with_name(path.name + '.legacy')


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


def _sync_directory(path: Path) -> None:
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _move_legacy_backup(source: Path, target: Path) -> None:
    # Old workers reopen the SQL file to validate and compress it. Neither
    # its age nor a stable size tells us the worker has finished.
    if source.with_suffix('').exists():
        return

    # Never publish a hard link to a legacy writer's open file. A snapshot
    # also works when the depository is mounted on a different filesystem.
    before = _identity(source.stat())
    with TemporaryDirectory(dir=target.parent) as workspace:
        staged = Path(workspace) / source.name
        shutil.copy2(source, staged)
        with staged.open('rb') as archive:
            complete = _complete_archive(archive)
            os.fsync(archive.fileno())
        if source.with_suffix('').exists() or before != _identity(source.stat()):
            return
        if complete:
            # Keep imported generations separate from the mutable worker output.
            # A legacy task has a completion timestamp and size, but no inode ID.
            versions = _versions(target)
            versions.mkdir(mode=0o700, exist_ok=True)
            if versions.is_symlink():
                raise PermissionError(f'Unexpected symlink at {versions}')
            # A failed source unlink can be retried without growing a second copy.
            destination = versions / ('-'.join(map(str, before)) + '.sql.gz')
        else:
            destination = target.with_name(f'{uuid4()}-{source.name}.incomplete')
        os.replace(staged, destination)
        # Persist the rename and both potentially new directories before
        # removing the restore point, even on a different source filesystem.
        if destination.parent != target.parent:
            _sync_directory(destination.parent)
        _sync_directory(target.parent)
        _sync_directory(target.parent.parent)
        if not source.with_suffix('').exists() and before == _identity(source.stat()):
            source.unlink()


def migrate_legacy_backups() -> None:
    """Only the configured database's completed dump belongs to this instance."""
    source = legacy_path()
    if source.is_symlink() or not source.is_file():
        return
    target = backup_path()
    with publication_lock(target.parent):
        if source.is_file() and not source.is_symlink():
            _move_legacy_backup(source, target)


def _archive_candidates(path: Path, task: dict | None) -> list[Path]:
    """Only the latest-backup request may fall back to an older archive."""
    if task is not None and task.get('path') == str(path):
        return [path]

    candidates = []
    versions = _versions(path)
    try:
        if versions.is_dir() and not versions.is_symlink():
            candidates.extend(versions.glob('*.sql.gz'))
    except OSError:
        if task is not None:
            raise
        logger.exception('Could not list imported backups in %s', versions)
    if task is None:
        candidates.append(path)

    available = {}
    for candidate in candidates:
        try:
            stat = candidate.lstat()
        except FileNotFoundError:
            if task is not None:
                raise
            continue
        except OSError:
            # An unknown generation could make an exact match ambiguous.
            if task is not None:
                raise
            logger.exception('Could not inspect backup %s', candidate)
            continue
        if S_ISREG(stat.st_mode):
            available[candidate] = stat

    if task is None:
        return sorted(available, key=lambda p: available[p].st_mtime_ns, reverse=True)

    # A completion timestamp only bounds the write time. A missing generation
    # must never resolve to an earlier archive of the same size.
    matches = [
        candidate for candidate, stat in available.items()
        if stat.st_mtime_ns == task.get('mtime_ns') and stat.st_size == task.get('size')
    ]
    return matches if len(matches) == 1 else []


def open_backup(
    task: dict | None = None, *, notification: dict | None = None
) -> BinaryIO | None:
    """Return the validated open file. The caller owns the handle."""
    try:
        path = backup_path()
        legacy = legacy_path()
        if notification is not None:
            task = {**notification, 'path': str(path)}
        if task is not None and task.get('path') not in (str(path), str(legacy)):
            return None
        try:
            migrate_legacy_backups()
        except OSError:
            logger.exception('Could not migrate %s. Keep static access blocked and retry.', legacy)
        if task is not None and task.get('path') == str(legacy) and legacy.exists():
            return None
        for selected in _archive_candidates(path, task):
            try:
                with ExitStack() as files:
                    archive = files.enter_context(selected.open('rb'))
                    stat = os.fstat(archive.fileno())
                    if task is not None and (
                        task.get('size') != stat.st_size
                        or task.get('mtime_ns') != stat.st_mtime_ns
                    ):
                        return None
                    if _complete_archive(archive):
                        files.pop_all()
                        return archive
            except OSError:
                if task is not None:
                    raise
                logger.exception('Could not read backup %s', selected)
    except FileNotFoundError:
        return None
    except OSError:
        logger.exception('Could not prepare the database backup for download')
    return None
