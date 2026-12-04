from specifyweb.specify import models
from specifyweb.specify.api.crud import post_resource, update_obj
from specifyweb.specify.api.serializers import uri_for_model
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
