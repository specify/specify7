import importlib
import json

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase


migrate = importlib.import_module(
    'specifyweb.backend.setup_tool.migrations.0002_global_preferences'
).migrate_global_preferences


class GlobalPreferencesMigrationTests(TestCase):
    def setUp(self):
        self.apps = MigrationExecutor(connection).loader.project_state(
            [('setup_tool', '0001_ensure_discipline_resource_dirs')]
        ).apps
        self.Directory = self.apps.get_model('specify', 'Spappresourcedir')
        self.Resource = self.apps.get_model('specify', 'Spappresource')
        self.Data = self.apps.get_model('specify', 'Spappresourcedata')
        user_model = self.apps.get_model('specify', 'Specifyuser')
        self.user = user_model.objects.create(name='migration-user', password='')
        self.Directory.objects.filter(
            collection=None, discipline=None, usertype='Global Prefs', ispersonal=False
        ).delete()

    def make_directory(self):
        return self.Directory.objects.create(usertype='Global Prefs', ispersonal=False)

    def make_resource(self, directory, name, data):
        resource = self.Resource.objects.create(
            spappresourcedir=directory,
            specifyuser=self.user,
            name=name,
            level=0,
        )
        self.Data.objects.create(spappresource=resource, data=data)
        return resource

    def test_multiple_directories_preserve_legacy_preferences(self):
        first = self.make_directory()
        second = self.make_directory()
        legacy = self.make_resource(second, 'preferences', b'auditing.do_audits=false')

        migrate(self.apps, None)

        self.assertEqual(self.Directory.objects.filter(pk__in=[first.pk, second.pk]).count(), 2)
        self.assertTrue(self.Resource.objects.filter(pk=legacy.pk).exists())
        target = self.Resource.objects.get(
            spappresourcedir=first, name='GlobalPreferences'
        )
        data = self.Data.objects.get(spappresource=target).data
        self.assertFalse(json.loads(bytes(data))['general']['auditing']['enableAuditLog'])

    def test_existing_target_in_second_directory_is_reused(self):
        first = self.make_directory()
        second = self.make_directory()
        target = self.make_resource(second, 'GlobalPreferences', b'{"custom": true}')

        migrate(self.apps, None)

        targets = self.Resource.objects.filter(
            spappresourcedir__in=[first, second], name='GlobalPreferences'
        )
        self.assertEqual(list(targets.values_list('pk', flat=True)), [target.pk])
        self.assertEqual(bytes(self.Data.objects.get(spappresource=target).data), b'{"custom": true}')

    def test_missing_directory_is_created(self):
        migrate(self.apps, None)

        self.assertTrue(self.Resource.objects.filter(
            spappresourcedir__usertype='Global Prefs',
            name='GlobalPreferences',
        ).exists())
