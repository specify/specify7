import fcntl
import gzip
import logging
import os
import shutil
import zlib
from collections import deque
from contextlib import ExitStack, contextmanager
from datetime import datetime
from pathlib import Path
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


def _complete_file(path: Path) -> bool:
    with path.open('rb') as archive:
        return _complete_archive(archive)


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
        complete = _complete_file(staged)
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


def _imported_archives(path: Path) -> list[Path]:
    versions = _versions(path)
    if not versions.is_dir() or versions.is_symlink():
        return []
    return [p for p in versions.glob('*.sql.gz') if not p.is_symlink() and p.is_file()]


def _select_archive(path: Path, task: dict | None) -> Path | None:
    if task is not None and task.get('path') == str(path):
        return path

    imported = _imported_archives(path)
    if task is None:
        if path.is_file():
            imported.append(path)
        return max(imported, key=lambda p: p.stat().st_mtime_ns, default=None)

    # An older worker recorded its completion time just after closing the gzip.
    # Never substitute the current worker's file, even for equal-sized dumps.
    timestamp = task.get('timestamp')
    if timestamp:
        try:
            completed = datetime.fromisoformat(timestamp).timestamp()
        except (TypeError, ValueError, OverflowError):
            return None
        # Early private workers emitted notifications without a generation.
        # Only a notification (never a legacy task) can refer to either location.
        candidates = []
        for candidate in imported:
            stat = candidate.stat()
            if stat.st_mtime <= completed and stat.st_size == task.get('size', stat.st_size):
                candidates.append(candidate)
        if task.get('type') == 'backup-succeeded' and path.is_file():
            stat = path.stat()
            if stat.st_mtime <= completed and stat.st_size == task['size']:
                # An old message has no source path. Do not guess between stores.
                return None if candidates else path
        imported = candidates
    if len(imported) > 1 and not timestamp:
        return None
    imported.sort(key=lambda p: p.stat().st_mtime_ns, reverse=True)
    if len(imported) > 1 and imported[0].stat().st_mtime_ns == imported[1].stat().st_mtime_ns:
        return None
    return imported[0] if imported else None


def open_backup(
    task: dict | None = None, *, notification: dict | None = None
) -> BinaryIO | None:
    """Return the validated open file. The caller owns the handle."""
    try:
        path = backup_path()
        legacy = legacy_path()
        if notification is not None:
            task = {**notification, 'path': str(path if 'mtime_ns' in notification else legacy)}
        if task is not None and task.get('path') not in (str(path), str(legacy)):
            return None
        try:
            migrate_legacy_backups()
        except OSError:
            logger.exception('Could not migrate %s. Keep static access blocked and retry.', legacy)
        if task is not None and task.get('path') == str(legacy) and legacy.exists():
            return None
        selected = _select_archive(path, task)
        if selected is None:
            return None
        with ExitStack() as files:
            archive = files.enter_context(selected.open('rb'))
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
