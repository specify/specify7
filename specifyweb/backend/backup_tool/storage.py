import errno
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from django.conf import settings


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


def _publish_legacy_backup(source: Path, target: Path) -> None:
    """Create the private archive without replacing an existing backup."""
    try:
        os.link(source, target)
    except FileExistsError:
        if not source.samefile(target):
            os.link(source, target.with_name(f'{uuid4()}-{source.name}'))


def _move_legacy_backup(source: Path, target: Path) -> None:
    try:
        _publish_legacy_backup(source, target)
    except OSError as exc:
        if exc.errno != errno.EXDEV:
            raise
        # The depository may itself be a mount point. Stage the entire
        # copy on the destination filesystem before making it available.
        with TemporaryDirectory(dir=target.parent) as workspace:
            staged = Path(workspace) / source.name
            shutil.copy2(source, staged)
            _publish_legacy_backup(staged, target)
    source.unlink()


def migrate_legacy_backups() -> None:
    """Retire old dumps for all databases sharing this depository on startup."""
    depository = Path(settings.DEPOSITORY_DIR)
    if not depository.is_dir():
        return
    for source in depository.iterdir():
        if (
            not source.name.endswith(('.sql', '.sql.gz'))
            or source.is_symlink()
            or not source.is_file()
        ):
            continue
        target = backup_directory() / source.name
        try:
            _move_legacy_backup(source, target)
        except FileNotFoundError:
            # Another web or worker process may have finished the move.
            if source.exists():
                raise
