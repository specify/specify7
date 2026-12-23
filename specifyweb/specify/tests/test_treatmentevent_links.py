from django.db import connection
from django.db.migrations.exceptions import IrreversibleError
from django.db.migrations.executor import MigrationExecutor

from specifyweb.backend.businessrules.exceptions import BusinessRuleException
from specifyweb.specify import models
from specifyweb.specify.api.crud import get_collection, get_resource, post_resource, put_resource
from specifyweb.specify.api.serializers import uri_for_model
from specifyweb.specify.datamodel import datamodel
from specifyweb.specify.tests.test_api import ApiTests, ApiTransactionTests, skip_perms_check


class TreatmentEventLinkTests(ApiTests):
    def test_specify6_permission_relationships_are_absent_from_datamodel(self):
        for table_name in ('SpPermission', 'SpPrincipal', 'SpecifyUser'):
            with self.subTest(table=table_name):
                table = datamodel.get_table_strict(table_name)
                self.assertFalse(any(rel.type == 'many-to-many' for rel in table.relationships))

    def test_link_and_unlink_from_both_sides(self):
        first, second = self.collectionobjects[:2]
        event = post_resource(self.collection, self.agent, 'treatmentevent', {
            'division': uri_for_model('division', self.division.pk),
            'collectionobjects': {
                'update': [uri_for_model('collectionobject', first.pk), uri_for_model('collectionobject', second.pk)],
            },
        })

        response = get_resource('treatmentevent', event.pk, skip_perms_check)
        self.assertEqual(response['collectionobjects'], f'/api/specify/collectionobject/?treatmentevents={event.pk}')
        objects = get_collection(self.collection, 'collectionobject', skip_perms_check, params={'treatmentevents': event.pk})
        self.assertSetEqual({obj['id'] for obj in objects['objects']}, {first.pk, second.pk})
        self.assertEqual(first.treatmentevents.get(), event)
        self.assertEqual(second.treatmentevents.get(), event)

        put_resource(self.collection, self.agent, 'collectionobject', first.pk, first.version, {
            'treatmentevents': {'remove': [uri_for_model('treatmentevent', event.pk)]},
        })
        self.assertEqual(list(event.collectionobjects.all()), [second])

        first.refresh_from_db()
        put_resource(self.collection, self.agent, 'collectionobject', first.pk, first.version, {
            'treatmentevents': {'update': [uri_for_model('treatmentevent', event.pk)]},
        })
        self.assertEqual(event.collectionobjects.count(), 2)

        second.delete()
        self.assertEqual(list(event.collectionobjects.all()), [first])

    def test_project_links_are_exposed_and_editable_on_both_sides(self):
        first, second = self.collectionobjects[:2]
        project = models.Project.objects.create(
            collectionmemberid=self.collection.pk, projectname='Shared Project',
        )
        put_resource(self.collection, self.agent, 'collectionobject', first.pk, first.version, {
            'projects': {'update': [uri_for_model('project', project.pk)]},
        })
        put_resource(self.collection, self.agent, 'project', project.pk, project.version, {
            'collectionobjects': {'update': [uri_for_model('collectionobject', second.pk)]},
        })
        self.assertCountEqual(project.collectionobjects.all(), [first, second])
        response = get_resource('collectionobject', first.pk, skip_perms_check)
        self.assertEqual(response['projects'], f'/api/specify/project/?collectionobjects={first.pk}')

        first.refresh_from_db()
        with self.assertRaisesMessage(BusinessRuleException, 'Invalid resource URI for projects.'):
            put_resource(self.collection, self.agent, 'collectionobject', first.pk, first.version, {
                'projects': {'remove': [uri_for_model('collectionobject', project.pk)]},
            })
        put_resource(self.collection, self.agent, 'collectionobject', first.pk, first.version, {
            'projects': {'remove': [uri_for_model('project', project.pk)]},
        })
        self.assertEqual(list(project.collectionobjects.all()), [second])


class TreatmentEventLinkMigrationTests(ApiTransactionTests):
    before = ('specify', '0049_determination_current_taxon_index')
    after = ('specify', '0052_replace_treatmentevent_collectionobject_field')

    @staticmethod
    def migrate(target):
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return executor.loader.project_state([target]).apps

    def test_upgrade_and_rollback_preserve_existing_links(self):
        # Always restore the latest schema before Django flushes the test database.
        self.addCleanup(self.migrate, self.after)
        old_apps = self.migrate(self.before)
        first, second = self.collectionobjects[:2]
        old_events = old_apps.get_model('specify', 'Treatmentevent').objects
        linked = old_events.create(collectionobject_id=first.pk, division_id=self.division.pk)
        unlinked = old_events.create(division_id=self.division.pk)
        container = models.Splocalecontainer.objects.create(
            name='treatmentevent', schematype=0, discipline=self.discipline,
        )
        item = container.items.create(name='collectionObject', ishidden=True)
        label = item.names.create(language='en', text='Custom specimen label')

        self.migrate(self.after)
        event = models.Treatmentevent.objects.get(pk=linked.pk)
        self.assertEqual(list(event.collectionobjects.all()), [first])
        self.assertFalse(models.Treatmentevent.objects.get(pk=unlinked.pk).collectionobjects.exists())
        item.refresh_from_db()
        label.refresh_from_db()
        self.assertEqual(item.name, 'collectionObjects')
        self.assertEqual(item.type, 'ManyToMany')
        self.assertTrue(item.ishidden)
        self.assertEqual(label.text, 'Custom specimen label')

        event.collectionobjects.add(second)
        with self.assertRaises(IrreversibleError):
            self.migrate(self.before)
        self.assertEqual(event.collectionobjects.count(), 2)

        event.collectionobjects.remove(second)
        restored_apps = self.migrate(self.before)
        restored_events = restored_apps.get_model('specify', 'Treatmentevent').objects
        self.assertEqual(restored_events.get(pk=linked.pk).collectionobject_id, first.pk)
        self.assertIsNone(restored_events.get(pk=unlinked.pk).collectionobject_id)
        item.refresh_from_db()
        self.assertEqual(item.name, 'collectionObject')
