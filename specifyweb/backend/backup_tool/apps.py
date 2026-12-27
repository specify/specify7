from django.apps import AppConfig


class BackupToolConfig(AppConfig):
    default_auto_field = 'django.db.models.AutoField'
    name = 'specifyweb.backend.backup_tool'

    def ready(self):
        from .storage import migrate_legacy_backups

        migrate_legacy_backups()
