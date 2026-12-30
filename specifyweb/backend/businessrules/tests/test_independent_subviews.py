from datetime import timedelta

from django.utils import timezone

from specifyweb.specify import models
from specifyweb.specify.api.crud import post_resource, update_obj
from specifyweb.specify.api.serializers import obj_to_data, uri_for_model
from specifyweb.specify.tests.test_api import ApiTests


class IndependentSubviewTests(ApiTests):
    def test_create_locality_and_link_to_collecting_event(self):
        locality_count = models.Locality.objects.count()
        locality = post_resource(
            self.collection,
            self.agent,
            'locality',
            {
                'localityname': 'Lawrence',
                'srclatlongunit': 0,
                'discipline': uri_for_model('discipline', self.discipline.id),
            },
        )

        locality.refresh_from_db()
        self.collectingevent.refresh_from_db()
        self.assertEqual(locality.localityname, 'Lawrence')
        self.assertEqual(locality.discipline_id, self.discipline.id)
        self.assertIsNone(self.collectingevent.locality_id)

        update_obj(
            self.collection,
            self.agent,
            'collectingevent',
            self.collectingevent.id,
            self.collectingevent.version,
            {'locality': uri_for_model('locality', locality.id)},
        )

        self.collectingevent.refresh_from_db()
        self.assertEqual(self.collectingevent.locality_id, locality.id)
        self.assertEqual(self.collectingevent.locality.localityname, 'Lawrence')
        self.assertEqual(models.Locality.objects.count(), locality_count + 1)

    def test_subview_changes_update_versions_and_modification_timestamps(self):
        for operation in ('add', 'edit', 'remove'):
            with self.subTest(operation=operation):
                accession = models.Accession.objects.create(
                    accessionnumber=f'metadata-{operation}',
                    division=self.division,
                )
                collection_object = self.collectionobjects[0]
                previous_timestamp = timezone.now() - timedelta(days=1)
                models.Accession.objects.filter(pk=accession.pk).update(
                    timestampmodified=previous_timestamp,
                )
                models.Collectionobject.objects.filter(pk=collection_object.pk).update(
                    accession=None if operation == 'add' else accession,
                    timestampmodified=previous_timestamp,
                )
                accession.refresh_from_db()
                collection_object.refresh_from_db()
                accession_version = accession.version
                object_version = collection_object.version
                accession_created = accession.timestampcreated
                object_created = collection_object.timestampcreated
                object_count = models.Collectionobject.objects.count()
                object_uri = uri_for_model('collectionobject', collection_object.id)

                if operation == 'edit':
                    object_data = obj_to_data(collection_object)
                    object_data['integer1'] = 10
                    changes = {'update': [object_data]}
                elif operation == 'add':
                    changes = {'update': [object_uri]}
                else:
                    changes = {'remove': [object_uri]}

                update_obj(
                    self.collection,
                    self.agent,
                    'accession',
                    accession.id,
                    accession_version,
                    {'collectionobjects': changes},
                )

                accession.refresh_from_db()
                collection_object.refresh_from_db()
                self.assertEqual(accession.version, accession_version + 1)
                self.assertEqual(collection_object.version, object_version + 1)
                self.assertGreater(accession.timestampmodified, previous_timestamp)
                self.assertGreater(collection_object.timestampmodified, previous_timestamp)
                self.assertEqual(accession.timestampcreated, accession_created)
                self.assertEqual(collection_object.timestampcreated, object_created)
                self.assertEqual(
                    collection_object.accession_id,
                    None if operation == 'remove' else accession.id,
                )
                self.assertEqual(models.Collectionobject.objects.count(), object_count)
                if operation == 'edit':
                    self.assertEqual(collection_object.integer1, 10)
