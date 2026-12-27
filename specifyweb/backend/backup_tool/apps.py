import logging

from django.apps import AppConfig
from django.conf import settings

logger = logging.getLogger(__name__)


class BackupToolConfig(AppConfig):
    default_auto_field = 'django.db.models.AutoField'
    name = 'specifyweb.backend.backup_tool'

    def ready(self):
        from .storage import migrate_legacy_backups

        try:
            migrate_legacy_backups()
        except OSError:
            logger.exception(
                'Unable to migrate legacy backups from %s. Keep static access blocked '
                'and restart after correcting the storage issue to retry.',
                settings.DEPOSITORY_DIR,
            )
