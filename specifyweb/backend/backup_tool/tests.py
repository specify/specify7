import errno
import gzip
import json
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
from . import storage, views
from .backup_task import backup_database_task
from .storage import backup_path, migrate_legacy_backups, open_backup

ARCHIVE = gzip.compress(b'CREATE TABLE example;\n-- Dump completed on Tuesday\n')
OLDER = gzip.compress(b'-- Dump completed on Monday\n')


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

    def assert_task_status(self, expected, *, download_available):
        response = views.backup_status(self.request, 'task')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data['taskstatus'], expected)
        self.assertIs(data['download_available'], download_available)

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_failed_worker_reports_failure_even_with_previous_backup(self, result, check):
        backup_path().write_bytes(ARCHIVE)
        result.return_value.state = 'FAILURE'
        result.return_value.traceback = None
        self.assert_task_status('FAILED', download_available=False)

    def test_upgrade_only_migrates_the_configured_database(self):
        for name in ('museum.sql.gz', 'other.sql.gz'):
            (self.public / name).write_bytes(ARCHIVE)
        (self.public / 'export.csv').write_text('export')
        migrate_legacy_backups()
        migrate_legacy_backups()
        self.assertCountEqual([p.name for p in self.public.iterdir()], ['export.csv', 'other.sql.gz'])
        private = backup_path().parent
        self.assertNotIn(self.public, backup_path().parents)
        self.assertEqual(private.stat().st_mode & 0o777, 0o700)
        with open_backup() as archive:
            self.assertEqual(archive.read(), ARCHIVE)

    @patch.object(views, 'check_permission_targets')
    @patch.object(views.Message.objects, 'filter')
    @patch('celery.result.AsyncResult')
    def test_only_latest_download_skips_corrupt_newer_archive(self, result, messages, check):
        path = backup_path()
        legacy = self.public / path.name
        for modified, data in ((100, OLDER), (200, ARCHIVE)):
            legacy.write_bytes(data)
            os.utime(legacy, (modified, modified))
            migrate_legacy_backups()
        path.write_bytes(ARCHIVE[:-4])
        os.utime(path, (300, 300))

        previous = json.loads(views.backup_previous(self.request).content)
        self.assertTrue(previous['exists'])
        self.assertEqual(previous['size'], len(ARCHIVE))
        self.assertEqual(previous['last_modified'], '1970-01-01T00:03:20Z')
        with closing(views.backup_download(self.request)) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)

        metadata = {'size': path.stat().st_size, 'mtime_ns': path.stat().st_mtime_ns}
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {'path': str(path), **metadata}
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
        messages.return_value.first.return_value = SimpleNamespace(content=json.dumps({
            'type': 'backup-succeeded', 'file': path.name, **metadata,
        }))
        self.request.GET = {'notification': '7'}
        self.assertEqual(views.backup_download(self.request).status_code, 404)

    @patch.object(views, 'check_permission_targets')
    def test_latest_download_skips_unreadable_candidates(self, check):
        path = backup_path()
        legacy = self.public / path.name
        legacy.write_bytes(OLDER)
        os.utime(legacy, (100, 100))
        migrate_legacy_backups()
        path.write_bytes(ARCHIVE)
        metadata = {'size': len(ARCHIVE), 'mtime_ns': path.stat().st_mtime_ns}
        original_open = Path.open
        validate = storage._complete_archive

        def fail_open(candidate, *args, **kwargs):
            if candidate == path:
                raise PermissionError('open denied')
            return original_open(candidate, *args, **kwargs)

        def fail_validation(archive):
            if Path(archive.name) == path:
                raise OSError(errno.EIO, 'read failed')
            return validate(archive)

        for operation, failure in (
            ('open', patch.object(Path, 'open', fail_open)),
            ('read', patch.object(storage, '_complete_archive', fail_validation)),
        ):
            with self.subTest(operation=operation), failure, self.assertLogs(storage.logger):
                previous = json.loads(views.backup_previous(self.request).content)
                self.assertEqual(previous['size'], len(OLDER))
                with closing(views.backup_download(self.request)) as response:
                    self.assertEqual(b''.join(response.streaming_content), OLDER)
                self.assertIsNone(open_backup({'path': str(path), **metadata}))
                self.assertIsNone(open_backup(notification=metadata))

    def test_unreadable_import_stat_only_allows_latest_fallback(self):
        path = backup_path()
        path.write_bytes(OLDER)
        os.utime(path, (100, 100))
        legacy = self.public / path.name
        legacy.write_bytes(ARCHIVE)
        # Create both files before import so their inodes are distinct.
        second = self.public / 'second.gz'
        second.write_bytes(ARCHIVE)
        mtime_ns = legacy.stat().st_mtime_ns
        os.utime(second, ns=(mtime_ns, mtime_ns))
        migrate_legacy_backups()
        imported, = path.parent.rglob('*.legacy/*.sql.gz')
        original_stat = Path.stat

        def failed_stat(error):
            def stat(candidate, *args, **kwargs):
                if candidate == imported:
                    raise error
                return original_stat(candidate, *args, **kwargs)

            return patch.object(Path, 'stat', stat)

        with failed_stat(PermissionError), self.assertLogs(storage.logger):
            with open_backup() as archive:
                self.assertEqual(archive.read(), OLDER)

        second.rename(legacy)
        migrate_legacy_backups()
        task = {'path': str(legacy), 'size': len(ARCHIVE), 'mtime_ns': mtime_ns}
        # Neither a permission error nor a stale listing proves a unique match.
        with failed_stat(PermissionError), self.assertLogs(storage.logger):
            self.assertIsNone(open_backup(task))
            with open_backup() as archive:
                self.assertEqual(archive.read(), ARCHIVE)
        with failed_stat(FileNotFoundError):
            self.assertIsNone(open_backup(task))
            with open_backup() as archive:
                self.assertEqual(archive.read(), ARCHIVE)

    def test_import_keeps_source_until_file_and_directories_are_durable(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(ARCHIVE)
        private = backup_path().parent
        with patch('os.fsync', side_effect=OSError('file sync failed')):
            with self.assertRaisesRegex(OSError, 'file sync failed'):
                migrate_legacy_backups()
        self.assertEqual(source.read_bytes(), ARCHIVE)
        self.assertFalse(list(private.rglob('*.sql.gz')))

        with patch('os.fsync', side_effect=[None, OSError('directory sync failed')]):
            with self.assertRaisesRegex(OSError, 'directory sync failed'):
                migrate_legacy_backups()
        self.assertEqual(source.read_bytes(), ARCHIVE)
        imported, = private.rglob('*.sql.gz')
        self.assertEqual(imported.read_bytes(), ARCHIVE)

        with patch('os.fsync', wraps=os.fsync) as sync:
            migrate_legacy_backups()
        self.assertEqual(sync.call_count, 4)
        self.assertFalse(source.exists())
        self.assertEqual(list(private.rglob('*.sql.gz')), [imported])
        self.assertEqual(imported.read_bytes(), ARCHIVE)

    def test_upgrade_preserves_both_copies_on_conflict(self):
        backup_path().write_bytes(ARCHIVE)
        old = self.public / 'museum.sql.gz'
        old.write_bytes(OLDER)
        os.utime(old, (1, 1))
        migrate_legacy_backups()
        with open_backup() as archive:
            self.assertEqual(archive.read(), ARCHIVE)
        self.assertFalse(list(self.public.iterdir()))
        self.assertCountEqual([p.read_bytes() for p in backup_path().parent.rglob('*.sql.gz')], [ARCHIVE, OLDER])

    def test_startup_logs_storage_failure_and_retries_next_time(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(ARCHIVE)
        config = apps.get_app_config('backup_tool')
        with (
            patch('shutil.copy2', side_effect=OSError(errno.EPERM, 'Copy denied')),
            self.assertLogs(config.name + '.apps', level='ERROR') as logs,
        ):
            config.ready()
        self.assertIn(str(self.public), logs.output[0])
        self.assertIn('Copy denied', logs.output[0])
        self.assertEqual(source.read_bytes(), ARCHIVE)
        config.ready()
        self.assertFalse(source.exists())
        with open_backup() as archive:
            self.assertEqual(archive.read(), ARCHIVE)

    def test_private_directory_error_identifies_path_and_required_mode(self):
        directory = backup_path().parent
        directory.chmod(0o750)
        with self.assertRaises(PermissionError) as failure:
            backup_path()
        self.assertIn(str(directory), str(failure.exception))
        self.assertIn('0700', str(failure.exception))

    def test_migration_publishes_one_readable_private_copy(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(ARCHIVE)
        migrate_legacy_backups()
        self.assertFalse(source.exists())
        with open_backup() as archive:
            self.assertEqual(archive.read(), ARCHIVE)
        self.assertEqual(len(list(backup_path().parent.rglob('*.sql.gz'))), 1)

    def test_failed_staging_copy_preserves_original(self):
        source = self.public / 'museum.sql.gz'
        source.write_bytes(ARCHIVE)
        with (
            patch('shutil.copy2', side_effect=OSError(errno.ENOSPC, 'Disk full')),
            self.assertRaises(OSError) as failure,
        ):
            migrate_legacy_backups()
        self.assertEqual(failure.exception.errno, errno.ENOSPC)
        self.assertEqual(source.read_bytes(), ARCHIVE)
        self.assertFalse(list(backup_path().parent.iterdir()))

    @patch('specifyweb.backend.backup_tool.backup_task._estimate_db_size_bytes', return_value=1)
    @patch('shutil.which', return_value='mysqldump')
    @patch.object(views.Message.objects, 'create')
    def test_storage_failure_notifies_requesting_user(self, create, which, estimate):
        backup_path().parent.chmod(0o750)
        with self.assertRaises(PermissionError):
            backup_database_task.run(user_id=7)
        create.assert_called_once()
        self.assertEqual(create.call_args.kwargs['user_id'], 7)
        message = json.loads(create.call_args.kwargs['content'])
        self.assertEqual(message['type'], 'backup-failed')
        self.assertIn('0700', message['exception'])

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
            self.assertEqual(result['mtime_ns'], backup_path().stat().st_mtime_ns)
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
        (self.public / 'museum.sql.gz').write_bytes(ARCHIVE)
        migrate_legacy_backups()
        metadata = views.backup_previous(self.request)
        self.assertContains(metadata, '/api/backup/download/')
        self.assertIn('no-store', metadata['Cache-Control'])
        with closing(resolve('/api/backup/download/').func(self.request)) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
            self.assertIn('no-store', response['Cache-Control'])
            self.assertIn('museum.sql.gz', response['Content-Disposition'])

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_task_download_only_serves_current_database(self, result, check):
        backup_path().write_bytes(ARCHIVE)
        task = result.return_value
        task.state = 'SUCCESS'
        task.info = {'path': str(self.public / 'export.csv')}
        (self.public / 'export.csv').write_text('unrelated')
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
        task.info = {
            'path': str(backup_path()), 'size': len(ARCHIVE),
            'mtime_ns': backup_path().stat().st_mtime_ns,
        }
        with closing(views.backup_download(self.request, 'task')) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_legacy_task_download_only_opens_migrated_archive(self, result, check):
        legacy = self.public / 'museum.sql.gz'
        legacy.write_bytes(ARCHIVE)
        task = result.return_value
        task.state = 'SUCCESS'
        task.info = {
            'path': str(legacy), 'size': len(ARCHIVE), 'mtime_ns': legacy.stat().st_mtime_ns,
        }
        migrate_legacy_backups()
        with closing(views.backup_download(self.request, 'task')) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
        task.info = {'path': str(self.public / 'another.sql.gz')}
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_late_worker_completion_publishes_new_archive_before_success(self, result, check):
        backup_path().write_bytes(OLDER)
        os.utime(backup_path(), (1, 1))
        migrate_legacy_backups()
        legacy = self.public / 'museum.sql.gz'
        legacy.write_bytes(ARCHIVE)
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {
            'path': str(legacy), 'size': len(ARCHIVE), 'mtime_ns': legacy.stat().st_mtime_ns,
        }
        self.assert_task_status('SUCCEEDED', download_available=True)
        self.assertFalse(legacy.exists())
        for task in ('task', None):
            with closing(views.backup_download(self.request, task)) as response:
                self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
        self.assertCountEqual([p.read_bytes() for p in backup_path().parent.rglob('*.sql.gz')], [ARCHIVE, OLDER])

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_incomplete_archives_are_never_offered(self, result, check):
        legacy = self.public / 'museum.sql.gz'
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {'path': str(legacy)}
        for incomplete in (ARCHIVE[:-4], gzip.compress(b'no footer'), b'not gzip'):
            with self.subTest(incomplete=incomplete):
                legacy.write_bytes(incomplete)
                migrate_legacy_backups()
                self.assertFalse(legacy.exists())
                self.assertFalse(backup_path().exists())
                self.assert_task_status('SUCCEEDED', download_available=False)
                self.assertEqual(views.backup_download(self.request).status_code, 404)
                self.assertNotContains(views.backup_previous(self.request), 'filename')
        backup_path().write_bytes(ARCHIVE)
        self.assertContains(views.backup_previous(self.request), 'filename')
        backup_path().write_bytes(ARCHIVE[:-1])
        self.assertEqual(views.backup_download(self.request).status_code, 404)

    @patch.object(views, 'check_permission_targets')
    def test_latest_download_retries_after_legacy_writer_finishes(self, check):
        raw = self.public / 'museum.sql'
        raw.write_bytes(b'working')
        legacy = self.public / 'museum.sql.gz'
        legacy.write_bytes(ARCHIVE[:-4])
        migrate_legacy_backups()
        self.assertTrue(raw.exists())
        self.assertTrue(legacy.exists())
        self.assertEqual(views.backup_download(self.request).status_code, 404)
        legacy.write_bytes(ARCHIVE)
        raw.unlink()
        with closing(views.backup_download(self.request)) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
        self.assertFalse(legacy.exists())

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_superseded_task_does_not_download_replacement(self, result, check):
        path = backup_path()
        path.write_bytes(ARCHIVE)
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {
            'path': str(path), 'size': len(ARCHIVE), 'mtime_ns': path.stat().st_mtime_ns,
        }
        os.utime(path, (1, 1))
        self.assert_task_status('SUCCEEDED', download_available=False)
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)

    @patch.object(views, 'check_permission_targets')
    def test_idle_legacy_writer_keeps_its_paths_during_startup_and_reads(self, check):
        raw = self.public / 'museum.sql'
        legacy = self.public / 'museum.sql.gz'
        legacy.write_bytes(ARCHIVE[:-4])
        with raw.open('wb') as writer:
            writer.write(b'partial')
            writer.flush()
            os.utime(raw, (1, 1))
            os.utime(legacy, (1, 1))
            migrate_legacy_backups()
            self.assertNotContains(views.backup_previous(self.request), 'filename')
            writer.write(b' completed')
        self.assertEqual(raw.read_bytes(), b'partial completed')
        self.assertEqual(legacy.read_bytes(), ARCHIVE[:-4])

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_failed_migration_does_not_hide_private_archive(self, result, check):
        path = backup_path()
        path.write_bytes(ARCHIVE)
        legacy = self.public / path.name
        legacy.write_bytes(OLDER)
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {
            'path': str(path), 'size': len(ARCHIVE), 'mtime_ns': path.stat().st_mtime_ns,
        }
        with (
            patch('shutil.copy2', side_effect=OSError(errno.ENOSPC, 'Disk full')),
            self.assertLogs(views.__package__ + '.storage', level='ERROR'),
        ):
            self.assert_task_status('SUCCEEDED', download_available=True)
            self.assertContains(views.backup_previous(self.request), path.name)
            for taskid in (None, 'task'):
                with closing(views.backup_download(self.request, taskid)) as response:
                    self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
            result.return_value.info = {'path': str(legacy)}
            self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
        self.assertEqual(legacy.read_bytes(), OLDER)

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_download_streams_validated_file_when_replaced(self, result, check):
        from . import storage

        path = backup_path()
        path.write_bytes(ARCHIVE)
        replacement = path.with_suffix('.next')
        replacement.write_bytes(OLDER)
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {
            'path': str(path), 'size': len(ARCHIVE), 'mtime_ns': path.stat().st_mtime_ns,
        }
        validate = storage._complete_archive

        def replace_after_validation(archive):
            valid = validate(archive)
            os.replace(replacement, path)
            return valid

        with patch.object(storage, '_complete_archive', side_effect=replace_after_validation):
            with closing(views.backup_download(self.request, 'task')) as response:
                self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
        self.assertEqual(path.read_bytes(), OLDER)

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_legacy_task_selects_retained_generation_not_newer_private_file(self, result, check):
        legacy = self.public / 'museum.sql.gz'
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {
            'path': str(legacy), 'size': len(OLDER), 'timestamp': '2026-01-01T00:00:00+00:00',
        }
        legacy.write_bytes(OLDER)
        os.utime(legacy, (1, 1))
        result.return_value.info['mtime_ns'] = legacy.stat().st_mtime_ns
        same_size = gzip.compress(b'-- Dump completed on Friday\n')
        self.assertEqual(len(same_size), len(OLDER))
        for private in (ARCHIVE, same_size):
            with self.subTest(size=len(private)):
                backup_path().write_bytes(private)
                self.assert_task_status('SUCCEEDED', download_available=True)
                with closing(views.backup_download(self.request, 'task')) as response:
                    self.assertEqual(b''.join(response.streaming_content), OLDER)
                with closing(views.backup_download(self.request)) as response:
                    self.assertEqual(b''.join(response.streaming_content), private)
        legacy.write_bytes(same_size)
        os.utime(legacy, (1800000000, 1800000000))
        migrate_legacy_backups()
        with closing(views.backup_download(self.request, 'task')) as response:
            self.assertEqual(b''.join(response.streaming_content), OLDER)

    @patch.object(views, 'check_permission_targets')
    @patch.object(views.Message.objects, 'filter')
    def test_notification_download_is_bound_to_user_and_archive(self, messages, check):
        legacy = self.public / 'museum.sql.gz'
        legacy.write_bytes(OLDER)
        os.utime(legacy, (1, 1))
        path = backup_path()
        path.write_bytes(ARCHIVE)
        request = RequestFactory().get('/', {'notification': '7'})
        request.user = self.request.user
        request.specify_user = self.request.specify_user
        os.utime(path, (1700000000, 1700000000))
        first = messages.return_value.first
        first.return_value = None
        self.assertEqual(views.backup_download(request).status_code, 404)
        messages.assert_called_once_with(pk='7', user=request.specify_user)
        first.return_value = SimpleNamespace(content=json.dumps({
            'type': 'backup-succeeded', 'file': path.name, 'size': len(ARCHIVE),
            'mtime_ns': path.stat().st_mtime_ns,
        }))
        with closing(views.backup_download(request)) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
            self.assertIn(path.name, response['Content-Disposition'])

    @patch.object(views, 'check_permission_targets')
    @patch('celery.result.AsyncResult')
    def test_task_rejects_multiple_exact_imported_matches(self, result, check):
        legacy = self.public / 'museum.sql.gz'
        second = self.public / 'second.gz'
        legacy.write_bytes(OLDER)
        second.write_bytes(gzip.compress(b'-- Dump completed on Friday\n'))
        os.utime(legacy, (100, 100))
        os.utime(second, (100, 100))
        mtime_ns = legacy.stat().st_mtime_ns
        result.return_value.state = 'SUCCESS'
        result.return_value.info = {
            'path': str(legacy), 'size': len(OLDER), 'mtime_ns': mtime_ns,
        }
        migrate_legacy_backups()
        with closing(views.backup_download(self.request, 'task')) as response:
            self.assertEqual(b''.join(response.streaming_content), OLDER)

        second.rename(legacy)
        migrate_legacy_backups()
        imported = backup_path().parent.rglob('*.sql.gz')
        self.assertEqual(
            [(p.stat().st_size, p.stat().st_mtime_ns) for p in imported],
            [(len(OLDER), mtime_ns)] * 2,
        )
        self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)

    @patch.object(views, 'check_permission_targets')
    @patch.object(views.Message.objects, 'filter')
    @patch('celery.result.AsyncResult')
    def test_missing_or_ambiguous_generation_never_returns_another_backup(
        self, result, messages, check
    ):
        legacy = self.public / 'museum.sql.gz'
        same_size = gzip.compress(b'-- Dump completed on Friday\n')
        self.assertEqual(len(same_size), len(OLDER))
        result.return_value.state = 'SUCCESS'
        self.request.GET = {'notification': '7'}

        # A and C were imported, but the requested B was overwritten before import.
        for modified, data in ((100, OLDER), (300, same_size)):
            legacy.write_bytes(data)
            os.utime(legacy, (modified, modified))
            migrate_legacy_backups()

        for timestamp in ('1970-01-01T00:03:20+00:00', '1970-01-01T00:06:40+00:00'):
            with self.subTest(timestamp=timestamp):
                metadata = {'size': len(OLDER), 'timestamp': timestamp}
                result.return_value.info = {'path': str(legacy), **metadata}
                messages.return_value.first.return_value = SimpleNamespace(content=json.dumps({
                    'type': 'backup-succeeded', 'file': legacy.name, **metadata,
                }))
                self.assert_task_status('SUCCEEDED', download_available=False)
                self.assertEqual(views.backup_download(self.request, 'task').status_code, 404)
                self.assertEqual(views.backup_download(self.request).status_code, 404)
        with open_backup() as latest:
            self.assertEqual(latest.read(), same_size)

    @patch.object(views, 'check_permission_targets')
    @patch.object(views.Message.objects, 'filter')
    def test_notification_handles_unavailable_storage(self, messages, check):
        path = backup_path()
        path.write_bytes(ARCHIVE)
        messages.return_value.first.return_value = SimpleNamespace(content=json.dumps({
            'type': 'backup-succeeded', 'file': path.name, 'size': len(ARCHIVE),
            'mtime_ns': path.stat().st_mtime_ns,
        }))
        self.request.GET = {'notification': '7'}
        path.parent.chmod(0o750)
        with self.assertLogs(views.__package__ + '.storage', level='ERROR'):
            self.assertEqual(views.backup_download(self.request).status_code, 404)
        path.parent.chmod(0o700)
        with closing(views.backup_download(self.request)) as response:
            self.assertEqual(b''.join(response.streaming_content), ARCHIVE)
