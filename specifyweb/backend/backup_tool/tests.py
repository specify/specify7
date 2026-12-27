import errno
import gzip
import os
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from django.apps import apps
from django.test import RequestFactory, SimpleTestCase
from django.urls import resolve

from specifyweb.backend.permissions.permissions import NoMatchingRuleException
from . import views
from .backup_task import backup_database_task
from .storage import backup_path, migrate_legacy_backups


class BackupTests(SimpleTestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.public = Path(temp.name) / 'depository'
        self.public.mkdir()
        settings = self.settings(DEPOSITORY_DIR=str(self.public), DATABASE_NAME='museum')
        settings.enable()
        self.addCleanup(settings.disable)
        self.request = RequestFactory().get('/')
        self.request.user = SimpleNamespace(is_authenticated=True)
        self.request.specify_user = SimpleNamespace(id=7)

    def test_upgrade_moves_archives_and_unfinished_dumps_once(self):
        for name in ('museum.sql.gz', 'other.sql.gz', 'museum.sql', 'export.csv'):
            (self.public / name).write_text(name)
        migrate_legacy_backups()
        migrate_legacy_backups()
        self.assertEqual(list(self.public.iterdir()), [self.public / 'export.csv'])
        private = backup_path().parent
        self.assertNotIn(self.public, backup_path().parents)
        self.assertEqual(private.stat().st_mode & 0o777, 0o700)
        for name in ('museum.sql.gz', 'other.sql.gz', 'museum.sql'):
            self.assertEqual((private / name).read_text(), name)

    def test_upgrade_preserves_both_copies_on_conflict(self):
        backup_path().write_text('new')
        (self.public / 'museum.sql.gz').write_text('old')
        migrate_legacy_backups()
        self.assertEqual(backup_path().read_text(), 'new')
        self.assertFalse(list(self.public.iterdir()))
        self.assertCountEqual([p.read_text() for p in backup_path().parent.iterdir()], ['old', 'new'])

    def test_startup_logs_storage_failure_and_retries_next_time(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(b'archive')
        config = apps.get_app_config('backup_tool')
        with (
            patch('os.link', side_effect=OSError(errno.EPERM, 'Link denied')),
            self.assertLogs(config.name + '.apps', level='ERROR') as logs,
        ):
            config.ready()
        self.assertIn(str(self.public), logs.output[0])
        self.assertIn('Link denied', logs.output[0])
        self.assertEqual(source.read_bytes(), b'archive')
        config.ready()
        self.assertFalse(source.exists())
        self.assertEqual(backup_path().read_bytes(), b'archive')

    def test_private_directory_error_identifies_path_and_required_mode(self):
        directory = backup_path().parent
        directory.chmod(0o750)
        with self.assertRaises(PermissionError) as failure:
            backup_path()
        self.assertIn(str(directory), str(failure.exception))
        self.assertIn('0700', str(failure.exception))

    def test_upgrade_across_filesystems(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(b'archive')
        link = os.link

        def link_on_same_device(src, dst):
            if src == source:
                raise OSError(errno.EXDEV, 'Cross-device link')
            return link(src, dst)

        with patch('os.link', side_effect=link_on_same_device):
            migrate_legacy_backups()
        self.assertFalse(source.exists())
        self.assertEqual(backup_path().read_bytes(), b'archive')
        self.assertEqual(list(backup_path().parent.iterdir()), [backup_path()])

    def test_failed_cross_device_copy_preserves_original(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(b'archive')
        with (
            patch('os.link', side_effect=OSError(errno.EXDEV, 'Cross-device link')),
            patch('shutil.copy2', side_effect=OSError(errno.ENOSPC, 'Disk full')),
            self.assertRaises(OSError) as failure,
        ):
            migrate_legacy_backups()
        self.assertEqual(failure.exception.errno, errno.ENOSPC)
        self.assertEqual(source.read_bytes(), b'archive')
        self.assertFalse(list(backup_path().parent.iterdir()))

    @patch('specifyweb.backend.backup_tool.backup_task._estimate_db_size_bytes', return_value=1)
    @patch('shutil.which', return_value='mysqldump')
    @patch.object(backup_database_task, 'update_state')
    def test_private_dump_and_failed_replacement(self, progress, which, estimate):
        contents = b'-- Dump completed on Tuesday\n'

        def dump(cmd, stdout, **kwargs):
            self.assertNotIn(self.public, Path(stdout.name).parents)
            stdout.write(contents)
            return SimpleNamespace(poll=lambda: 0, returncode=0, stderr=None)

        with patch('subprocess.Popen', side_effect=dump):
            result = backup_database_task.run()
            self.assertEqual(result['path'], str(backup_path()))
            self.assertEqual(gzip.decompress(backup_path().read_bytes()), contents)
            with patch('gzip.open', side_effect=OSError('disk full')):
                with self.assertRaises(OSError):
                    backup_database_task.run()
        self.assertEqual(gzip.decompress(backup_path().read_bytes()), contents)
        self.assertEqual(list(backup_path().parent.iterdir()), [backup_path()])
        self.assertFalse(list(self.public.iterdir()))

    def test_anonymous_requests_are_forbidden(self):
        self.request.user.is_authenticated = False
        for url in ('previous/', 'download/', 'download/task/'):
            match = resolve('/api/backup/' + url)
            self.assertEqual(match.func(self.request, **match.kwargs).status_code, 403)

    @patch('specifyweb.backend.permissions.permissions.query', return_value=(False, None, None))
    def test_downloads_require_backup_permission(self, query):
        for url in ('previous/', 'download/', 'download/task/'):
            match = resolve('/api/backup/' + url)
            with self.assertRaises(NoMatchingRuleException):
                match.func(self.request, **match.kwargs)
            query.assert_called_with(None, 7, '/export/backup', 'execute')

    @patch.object(views, 'check_permission_targets')
    def test_previous_backup_uses_protected_download(self, check):
        self.assertEqual(views.backup_download(self.request).status_code, 404)
        (self.public / 'museum.sql.gz').write_bytes(b'archive')
        migrate_legacy_backups()
        metadata = views.backup_previous(self.request)
        self.assertContains(metadata, '/api/backup/download/')
        self.assertIn('no-store', metadata['Cache-Control'])
        with closing(resolve('/api/backup/download/').func(self.request)) as response:
            self.assertEqual(b''.join(response.streaming_content), b'archive')
            self.assertIn('no-store', response['Cache-Control'])
            self.assertIn('museum.sql.gz', response['Content-Disposition'])

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_task_download_only_serves_current_database(self, result, check):
        backup_path().write_bytes(b'archive')
        task = result.return_value
        task.state = 'SUCCESS'
        task.info = {'path': str(self.public / 'export.csv')}
        (self.public / 'export.csv').write_text('unrelated')
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
        task.info = {'path': str(backup_path())}
        with closing(views.backup_download(self.request, 'task')) as response:
            self.assertEqual(b''.join(response.streaming_content), b'archive')

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_legacy_task_download_only_opens_migrated_archive(self, result, check):
        legacy = self.public / 'museum.sql.gz'
        legacy.write_bytes(b'archive')
        task = result.return_value
        task.state = 'SUCCESS'
        task.info = {'path': str(legacy)}
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
        migrate_legacy_backups()
        with closing(views.backup_download(self.request, 'task')) as response:
            self.assertEqual(b''.join(response.streaming_content), b'archive')
        task.info = {'path': str(self.public / 'another.sql.gz')}
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
