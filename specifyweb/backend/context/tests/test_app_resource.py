from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, mock_open, patch
from xml.etree import ElementTree

from django.conf import settings
from django.db import transaction
from django.test import Client, SimpleTestCase

from specifyweb.backend.context.app_resource import (
    get_app_resource,
    get_app_resource_from_db,
    get_data_view_queries_resource,
    merge_formatters,
)
from specifyweb.backend.context.publishing_permissions import (
    PublishingAccessDenied,
    ensure_publishing_values,
    export_feed_resource_contexts,
    export_feed_resource_names,
    filter_publishing_resources,
    is_publishing_resource,
    publishing_resources_q,
    validate_export_feed_data,
)
from specifyweb.backend.export.feed import get_feed_app_resource, update_feed
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.specify.api.exceptions import InvalidExportFeedException
from specifyweb.specify.models import (
    Agent,
    Collection,
    Spappresourcedata,
    Spappresourcedir,
    Spappresource,
    Spreport,
    Spviewsetobj,
    Specifyuser,
)
from specifyweb.specify.tests.test_api import ApiTests


FOUND_RESOURCE = ('<resource><text>"Value"</text></resource>', "text/xml", 4)


class TestMergeFormatters(SimpleTestCase):
    def test_inherits_named_formats_and_aggregators_without_replacing_custom_ones(self):
        custom = '''<formatters>
          <format class="Collector" name="Collector" default="true" title="Custom"/>
          <aggregators>
            <aggregator class="Collector" name="Collector" default="true" title="Custom"/>
          </aggregators>
        </formatters>'''
        defaults = '''<formatters>
          <format class="Collector" name="Collector" default="true" title="Default"/>
          <format class="Collector" name="CollectorID" default="false"/>
          <format class="Collector" name="Other" default="false"/>
          <aggregators>
            <aggregator class="Collector" name="Collector" default="true" title="Default"/>
            <aggregator class="Collector" name="Collector Identifiers" default="false" format="CollectorID"/>
            <aggregator class="Collector" name="Other" default="false"/>
          </aggregators>
        </formatters>'''

        merged = ElementTree.fromstring(merge_formatters(custom, defaults))
        self.assertEqual(
            [(node.get('name'), node.get('title')) for node in merged.findall('format')],
            [('Collector', 'Custom'), ('CollectorID', None)],
        )
        self.assertEqual(
            [
                (node.get('name'), node.get('title'))
                for node in merged.findall('aggregators/aggregator')
            ],
            [('Collector', 'Custom'), ('Collector Identifiers', None)],
        )
        self.assertEqual(
            [node.get('name') for node in merged.findall('format[@default="true"]')],
            ['Collector'],
        )
        without_aggregators = '''<formatters>
          <format class="Collector" name="Collector" default="true"/>
        </formatters>'''
        inherited = ElementTree.fromstring(
            merge_formatters(without_aggregators, defaults)
        )
        self.assertIsNotNone(
            inherited.find('aggregators/aggregator[@name="Collector Identifiers"]')
        )

    def test_backstop_id_formats_survive_custom_formatters(self):
        custom = '''<formatters>
          <format class="edu.ku.brc.specify.datamodel.Collector" name="Collector" default="true"/>
          <format class="edu.ku.brc.specify.datamodel.Determiner" name="Determiner" default="true"/>
          <format class="edu.ku.brc.specify.datamodel.AgentIdentifier" name="CustomIdentifier" default="true"/>
          <aggregators>
            <aggregator class="edu.ku.brc.specify.datamodel.Collector" name="Collector" default="true"/>
            <aggregator class="edu.ku.brc.specify.datamodel.Determiner" name="Determiner" default="true"/>
            <aggregator class="edu.ku.brc.specify.datamodel.AgentIdentifier" name="Custom Identifier" default="true"/>
          </aggregators>
        </formatters>'''
        backstop = (
            Path(settings.SPECIFY_CONFIG_DIR) / 'backstop' / 'dataobj_formatters.xml'
        ).read_text()
        merged = ElementTree.fromstring(merge_formatters(custom, backstop))

        for name in ('AgentIdentifier', 'CollectorID', 'DeterminerID'):
            self.assertIsNotNone(merged.find(f'format[@name="{name}"]'))
        for name in ('AgentIdentifier', 'Collector Identifiers', 'Determiner Identifiers'):
            self.assertIsNotNone(merged.find(f'aggregators/aggregator[@name="{name}"]'))
        self.assertEqual(
            [
                node.get('name')
                for node in merged.findall(
                    'format[@class="edu.ku.brc.specify.datamodel.AgentIdentifier"][@default="true"]'
                )
            ],
            ['CustomIdentifier'],
        )
        self.assertEqual(
            [
                node.get('name')
                for node in merged.findall(
                    'aggregators/aggregator[@class="edu.ku.brc.specify.datamodel.AgentIdentifier"][@default="true"]'
                )
            ],
            ['Custom Identifier'],
        )


class TestAppResource(ApiTests):

    @patch("specifyweb.backend.context.app_resource.load_resource_at_level")
    @patch("specifyweb.backend.context.app_resource.get_app_resource_from_db")
    def test_custom_formatters_inherit_backstop_aggregations(
        self, get_from_db: Mock, load_from_filesystem: Mock
    ):
        custom = '''<formatters>
          <format class="edu.ku.brc.specify.datamodel.Collector" name="Collector" default="true"/>
          <aggregators>
            <aggregator class="edu.ku.brc.specify.datamodel.Collector" name="Collector" default="true"/>
          </aggregators>
        </formatters>'''
        backstop = (
            Path(settings.SPECIFY_CONFIG_DIR) / 'backstop' / 'dataobj_formatters.xml'
        ).read_text()
        get_from_db.side_effect = lambda _collection, _user, level, _name: (
            (custom, 'text/xml', 1) if level == 'Collection' else None
        )
        load_from_filesystem.side_effect = lambda _collection, _user, level, _name: (
            (backstop, 'text/xml', 2) if level == 'Backstop' else None
        )

        result = get_app_resource(self.collection, self.specifyuser, 'DataObjFormatters')
        self.assertIsNotNone(result)
        merged = ElementTree.fromstring(result[0])
        self.assertIsNotNone(
            merged.find('aggregators/aggregator[@name="Collector Identifiers"]')
        )
        self.assertIsNotNone(
            merged.find('aggregators/aggregator[@name="Determiner Identifiers"]')
        )

    @patch("specifyweb.backend.context.app_resource.load_resource_at_level")
    @patch("specifyweb.backend.context.app_resource.get_app_resource_from_db")
    def test_data_view_queries_inherit_by_table(
        self, get_from_db: Mock, load_from_filesystem: Mock
    ):
        discipline = ('{"version": 1, "queries": {"Agent": {"fields": [{"marker": 1, "stringId": "Agent", "fieldName": "Name", "tableList": "Agent", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}, "Loan": {"fields": [{"marker": 2, "stringId": "Loan", "fieldName": "LoanNumber", "tableList": "Loan", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}}}', 'application/json', 1)
        personal = ('{"version": 1, "queries": {"Agent": {"fields": [{"marker": 3, "stringId": "Agent", "fieldName": "Name", "tableList": "Agent", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}}}', 'application/json', 2)
        get_from_db.side_effect = lambda _collection, _user, level, _name: {
            'Discipline': discipline,
            'Personal': personal,
        }.get(level)
        load_from_filesystem.return_value = None

        result = get_data_view_queries_resource(self.collection, self.specifyuser)

        self.assertIsNotNone(result)
        self.assertEqual(
            result[0],
            '{"version": 1, "queries": {"Agent": {"fields": [{"marker": 3, "stringId": "Agent", "fieldName": "Name", "tableList": "Agent", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}, "Loan": {"fields": [{"marker": 2, "stringId": "Loan", "fieldName": "LoanNumber", "tableList": "Loan", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}}}',
        )
        self.assertEqual(result[1:], ('application/json', 2))

    @patch("specifyweb.backend.context.app_resource.load_resource_at_level")
    @patch("specifyweb.backend.context.app_resource.get_app_resource_from_db")
    def test_data_view_queries_skip_malformed_override_entry(
        self, get_from_db: Mock, load_from_filesystem: Mock
    ):
        discipline = ('{"version": 1, "queries": {"Agent": {"fields": [{"marker": 1, "stringId": "Agent", "fieldName": "Name", "tableList": "Agent", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}, "Loan": {"fields": [{"marker": 2, "stringId": "Loan", "fieldName": "LoanNumber", "tableList": "Loan", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}}}', 'application/json', 1)
        personal = ('{"version": 1, "queries": {"Agent": {}, "Loan": {"fields": [{"marker": 3, "stringId": "Loan", "fieldName": "LoanNumber", "tableList": "Loan", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}}}', 'application/json', 2)
        get_from_db.side_effect = lambda _collection, _user, level, _name: {
            'Discipline': discipline,
            'Personal': personal,
        }.get(level)
        load_from_filesystem.return_value = None

        result = get_data_view_queries_resource(self.collection, self.specifyuser)

        self.assertIsNotNone(result)
        self.assertEqual(
            result[0],
            '{"version": 1, "queries": {"Agent": {"fields": [{"marker": 1, "stringId": "Agent", "fieldName": "Name", "tableList": "Agent", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}, "Loan": {"fields": [{"marker": 3, "stringId": "Loan", "fieldName": "LoanNumber", "tableList": "Loan", "isDisplay": true, "isNot": false, "sortType": 0, "operStart": 1, "startValue": "", "isRelFld": null}]}}}',
        )
        self.assertEqual(result[1:], ('application/json', 2))

    def test_no_name(self):
        c = Client()
        c.force_login(self.specifyuser)
        response = c.get("/context/app.resource")
        self._assertStatusCodeEqual(response, 404)

    @patch("specifyweb.backend.context.views.get_app_resource")
    def test_found(self, get_app_resource: Mock):
        c = Client()
        c.force_login(self.specifyuser)
        get_app_resource.return_value = FOUND_RESOURCE

        response = c.get("/context/app.resource?name='simple'")
        self._assertStatusCodeEqual(response, 200)
        self._assertContentEqual(response, FOUND_RESOURCE[0])
        self.assertEqual(response["content-type"], FOUND_RESOURCE[1])
        self.assertEqual(response["X-Record-ID"], str(FOUND_RESOURCE[2]))

    @patch("specifyweb.backend.context.views.get_app_resource")
    def test_not_found_not_quiet(self, get_app_resource: Mock):
        c = Client()
        c.force_login(self.specifyuser)
        get_app_resource.return_value = None

        response = c.get("/context/app.resource?name='simple'")
        self._assertStatusCodeEqual(response, 404)

    @patch("specifyweb.backend.context.views.get_app_resource")
    def test_not_found_quiet(self, get_app_resource: Mock):
        c = Client()
        c.force_login(self.specifyuser)
        get_app_resource.return_value = None

        response = c.get("/context/app.resource?name='simple'&quiet='true'")
        self._assertStatusCodeEqual(response, 204)

    def test_collection_preferences_cannot_be_modified_without_permission(self):
        directory = Spappresourcedir.objects.create(
            collection=self.collection,
            ispersonal=False,
        )
        resource = Spappresource.objects.create(
            spappresourcedir=directory,
            specifyuser=self.specifyuser,
            level=0,
            name="CollectionPreferences",
            mimetype="application/json",
        )
        Spappresourcedata.objects.create(
            spappresource=resource,
            data=b'{"general":{}}',
        )

        user = Specifyuser.objects.create(
            isloggedin=False,
            isloggedinreport=False,
            name="no-permission-user",
            password="test",
        )
        UserPolicy.objects.create(
            collection=self.collection,
            specifyuser=user,
            resource="/system/sp7/collection",
            action="access",
        )
        Agent.objects.create(
            agenttype=0,
            firstname="No",
            lastname="Permission",
            division=self.division,
            specifyuser=user,
        )

        c = Client()
        c.force_login(user)
        response = c.put(
            f"/api/specify/spappresource/{resource.id}/",
            data={"version": resource.version, "name": "Changed"},
            content_type="application/json",
        )

        self._assertStatusCodeEqual(response, 403)


class PublishingResourceAccessTests(ApiTests):
    def setUp(self):
        super().setUp()
        self.directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        self.resources = []
        for name, mimetype in (
            ('ExportFeed', 'text/xml'),
            ('Definition', 'application/vnd.specify.dwca+xml'),
            ('Other', 'text/xml'),
        ):
            resource = Spappresource.objects.create(
                spappresourcedir=self.directory, specifyuser=self.specifyuser,
                level=0, name=name, mimetype=mimetype,
            )
            data = Spappresourcedata.objects.create(spappresource=resource, data=b'<xml/>')
            self.resources.append((resource, data))
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource='%', action='%',
        )
        self.assertFalse(self.specifyuser.is_admin())
        self.client.force_login(self.specifyuser)

    def test_new_editor_uses_personal_directory_for_personal_key(self):
        self.specifyuser.usertype = 'Collection Manager'
        self.specifyuser.save(update_fields=['usertype'])
        other_user = Specifyuser.objects.create(
            name='other-personal-feed-user', password='unused', usertype='Guest',
        )
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        feed_data = Spappresourcedata.objects.create(
            spappresource=feed,
            data=(
                f'<feed><item collectionId="{self.collection.id}" userId="{other_user.id}" '
                'definition="SharedName"/></feed>'
            ).encode(),
        )
        personal_key = f'collection_{self.collection.id}_user_{self.specifyuser.id}'
        user_type_key = f'collection_{self.collection.id}_userType_Guest'
        collection_key = f'collection_{self.collection.id}'
        editor_url = '/specify/resources/app-resource/new/'
        params = {'name': 'SharedName', 'mimeType': 'text/xml'}

        with patch(
            'specifyweb.frontend.templatetags.script_manifest.open',
            mock_open(read_data='{"main.js": "/static/js/main.js"}'),
        ), patch(
            'specifyweb.frontend.views.ensure_publishing_values',
            wraps=ensure_publishing_values,
        ) as check_values:
            for key, status in (
                (personal_key, 200),
                (collection_key, 403),
                (user_type_key, 403),
                (personal_key + '_extra', 403),
                ('', 403),
            ):
                with self.subTest(directory_key=key):
                    response = self.client.get(
                        editor_url, {**params, 'directoryKey': key},
                    )
                    self.assertEqual(response.status_code, status, response.content)
                    if key == personal_key:
                        directory = check_values.call_args.kwargs['directory']
                        self.assertEqual(directory.collection_id, self.collection.id)
                        self.assertEqual(directory.discipline_id, self.discipline.id)
                        self.assertTrue(directory.ispersonal)
                        self.assertEqual(directory.specifyuser_id, self.specifyuser.id)
                        self.assertEqual(directory.usertype, 'collectionmanager')

            for name, mimetype in (
                ('ExportFeed', 'text/xml'),
                ('Ordinary', 'application/vnd.specify.dwca+xml'),
            ):
                with self.subTest(name=name):
                    response = self.client.get(editor_url, {
                        'directoryKey': personal_key, 'name': name, 'mimeType': mimetype,
                    })
                    self.assertEqual(response.status_code, 403, response.content)

            feed_data.data = (
                f'<feed><item collectionId="{self.collection.id}" '
                f'userId="{self.specifyuser.id}" definition="SharedName"/></feed>'
            ).encode()
            feed_data.save(update_fields=['data'])
            response = self.client.get(
                editor_url, {**params, 'directorykey': personal_key},
            )
            self.assertEqual(response.status_code, 403, response.content)

        feed_data.data = (
            f'<feed><item collectionId="{self.collection.id}" userId="{other_user.id}" '
            'definition="SharedName"/></feed>'
        ).encode()
        feed_data.save(update_fields=['data'])
        response = self.client.post(
            '/context/user_resource/',
            data={**params, 'mimetype': 'text/xml', 'metadata': '', 'data': '<xml/>'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        directory = Spappresource.objects.get(pk=response.json()['id']).spappresourcedir
        self.assertTrue(directory.ispersonal)
        self.assertEqual(directory.specifyuser_id, self.specifyuser.id)
        self.assertEqual(directory.usertype, 'collectionmanager')

    def test_new_editor_uses_usertype_from_directory_key(self):
        feed_user = Specifyuser.objects.create(
            name='usertype-feed-user', password='unused', usertype='Guest',
        )
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(
            spappresource=feed,
            data=(
                f'<feed><item collectionId="{self.collection.id}" userId="{feed_user.id}" '
                'definition="SharedName"/></feed>'
            ).encode(),
        )
        editor_url = '/specify/resources/app-resource/new/'
        params = {'name': 'SharedName', 'mimeType': 'text/xml'}

        with patch(
            'specifyweb.frontend.templatetags.script_manifest.open',
            mock_open(read_data='{"main.js": "/static/js/main.js"}'),
        ), patch(
            'specifyweb.frontend.views.ensure_publishing_values',
            wraps=ensure_publishing_values,
        ) as check_values:
            for key, status in (
                (f'collection_{self.collection.id}_userType_Manager', 200),
                (f'collection_{self.collection.id}_userType_Guest', 403),
                (f'collection_{self.collection.id}', 403),
                (f'collection_{self.collection.id}_userType_', 403),
            ):
                with self.subTest(directory_key=key):
                    response = self.client.get(
                        editor_url, {**params, 'directoryKey': key},
                    )
                    self.assertEqual(response.status_code, status, response.content)
                    if status == 200:
                        directory = check_values.call_args.kwargs['directory']
                        self.assertEqual(directory.collection_id, self.collection.id)
                        self.assertEqual(directory.discipline_id, self.discipline.id)
                        self.assertEqual(directory.usertype, 'manager')
                        self.assertFalse(directory.ispersonal)

            for name, mimetype in (
                ('ExportFeed', 'text/xml'),
                ('Ordinary', 'application/vnd.specify.dwca+xml'),
            ):
                with self.subTest(name=name):
                    response = self.client.get(editor_url, {
                        'directoryKey': f'collection_{self.collection.id}_userType_Manager',
                        'name': name, 'mimeType': mimetype,
                    })
                    self.assertEqual(response.status_code, 403, response.content)

    def test_feed_context_ids_accept_extensive_leading_zeroes(self):
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        feed_data = Spappresourcedata.objects.create(spappresource=feed, data=b'<feed/>')
        referenced = Spappresource.objects.create(
            spappresourcedir=self.directory, specifyuser=self.specifyuser,
            level=0, name='Referenced', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(spappresource=referenced, data=b'<xml/>')
        padded = '0' * 4400
        for collection_id, user_id in (
            (padded + str(self.collection.id), str(self.specifyuser.id)),
            (str(self.collection.id), padded + str(self.specifyuser.id)),
            (padded + str(self.collection.id), padded + str(self.specifyuser.id)),
        ):
            with self.subTest(padded_collection=len(collection_id) > 10, padded_user=len(user_id) > 10):
                feed_data.data = (
                    f'<feed><item collectionId="{collection_id}" userId="{user_id}" '
                    'definition="Referenced"/></feed>'
                ).encode()
                feed_data.save()
                contexts = export_feed_resource_contexts()
                self.assertEqual(
                    contexts['referenced'][0][:3],
                    (self.collection.id, self.discipline.id, self.specifyuser.id),
                )
                ordinary = self.resources[2][0]
                response = self.client.get(f'/api/specify/spappresource/{ordinary.id}/')
                self.assertEqual(response.status_code, 200, response.content)
                response = self.client.get('/api/specify/spappresource/', {'domainfilter': 'false'})
                self.assertEqual(response.status_code, 200, response.content)
                ids = {item['id'] for item in response.json()['objects']}
                self.assertIn(ordinary.id, ids)
                self.assertNotIn(referenced.id, ids)

    def test_all_zero_feed_context_ids_remain_unresolved(self):
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        feed_data = Spappresourcedata.objects.create(spappresource=feed, data=b'<feed/>')
        zeroes = '0' * 4400
        for collection_id, user_id in (
            (zeroes, str(self.specifyuser.id)),
            (str(self.collection.id), zeroes),
        ):
            with self.subTest(zero_collection=collection_id == zeroes):
                feed_data.data = (
                    f'<feed><item collectionid="{collection_id}" userid="{user_id}" '
                    'definition="Referenced"/></feed>'
                ).encode()
                feed_data.save()
                with self.assertLogs('specifyweb.backend.context.publishing_permissions', level='WARNING'):
                    self.assertEqual(export_feed_resource_contexts()['referenced'], [None])

    def test_feed_references_only_protect_resources_in_item_lookup_contexts(self):
        other_collection = Collection.objects.create(
            catalognumformatname='test', collectionname='OtherCollection',
            isembeddedcollectingevent=False, discipline=self.discipline,
        )
        other_user = Specifyuser.objects.create(
            name='other-feed-user', password='unused', usertype='Collection Manager',
        )
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(
            spappresource=feed,
            data=(
                f'<feed><item filename="test.zip" days="1" '
                f'collectionId="{other_collection.id}" userId="{other_user.id}" '
                'definition="SharedName" metadata="OtherMetadata"/></feed>'
            ).encode(),
        )

        def make_resource(directory, name='SharedName'):
            resource = Spappresource.objects.create(
                spappresourcedir=directory, specifyuser=self.specifyuser,
                level=0, name=name, mimetype='text/xml',
            )
            data = Spappresourcedata.objects.create(spappresource=resource, data=b'<xml/>')
            return resource, data

        ordinary, ordinary_data = make_resource(self.directory)
        relevant_directory = Spappresourcedir.objects.create(
            collection=other_collection, discipline=self.discipline, ispersonal=False,
        )
        relevant, relevant_data = make_resource(relevant_directory)
        discipline_directory = Spappresourcedir.objects.create(
            discipline=self.discipline, ispersonal=False,
        )
        discipline_resource, _ = make_resource(discipline_directory)
        common_resource, _ = make_resource(feed_directory)
        other_personal = Spappresourcedir.objects.create(
            collection=other_collection, discipline=self.discipline,
            ispersonal=True, specifyuser=self.specifyuser,
        )
        personal_resource, _ = make_resource(other_personal)
        feed_personal = Spappresourcedir.objects.create(
            collection=other_collection, discipline=self.discipline,
            ispersonal=True, specifyuser=other_user,
        )
        feed_personal_resource, _ = make_resource(feed_personal)
        usertype_directory = Spappresourcedir.objects.create(
            collection=other_collection, discipline=self.discipline,
            ispersonal=False, usertype='collectionmanager',
        )
        usertype_resource, _ = make_resource(usertype_directory)
        other_usertype_directory = Spappresourcedir.objects.create(
            collection=other_collection, discipline=self.discipline,
            ispersonal=False, usertype='guest',
        )
        other_usertype_resource, _ = make_resource(other_usertype_directory)

        visible_ids = set(filter_publishing_resources(
            Spappresource.objects.filter(pk__in=[
                ordinary.pk, relevant.pk, discipline_resource.pk,
                common_resource.pk, personal_resource.pk, feed_personal_resource.pk,
                usertype_resource.pk, other_usertype_resource.pk,
            ]), self.specifyuser,
        ).values_list('pk', flat=True))
        self.assertEqual(visible_ids, {
            ordinary.pk, personal_resource.pk, other_usertype_resource.pk,
        })
        response = self.client.get('/api/specify/spappresource/', {'domainfilter': 'false'})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn(ordinary.pk, {item['id'] for item in response.json()['objects']})
        for resource, data, status in (
            (ordinary, ordinary_data, 200),
            (relevant, relevant_data, 403),
        ):
            for url in (
                f'/api/specify/spappresource/{resource.id}/',
                f'/api/specify/spappresourcedata/{data.id}/',
            ):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status, response.content)
        response = self.client.get('/context/app.resource', {'name': 'SharedName'})
        self.assertEqual(response.status_code, 200, response.content)
        with patch(
            'specifyweb.frontend.templatetags.script_manifest.open',
            mock_open(read_data='{"main.js": "/static/js/main.js"}'),
        ):
            response = self.client.get(
                '/specify/resources/app-resource/new/',
                {'name': 'SharedName', 'mimetype': 'text/xml'},
            )
        self.assertEqual(response.status_code, 200, response.content)
        response = self.client.put(
            f'/context/collection_resource/{ordinary.id}/',
            data={'name': 'SharedName', 'mimetype': 'text/xml', 'metadata': '', 'data': '<updated/>'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 204, response.content)
        response = self.client.post(
            '/context/collection_resource/',
            data={'name': 'OtherMetadata', 'mimetype': 'text/xml', 'metadata': '', 'data': '<xml/>'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)
        response = self.client.put(
            f'/api/specify/spappresourcedir/{self.directory.id}/',
            data={'version': self.directory.version, 'collection': f'/api/specify/collection/{other_collection.id}/'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 403, response.content)


    def test_export_feed_references_are_protected_from_shadow_resources(self):
        names = ('ReferencedDwcaDefinition', 'ReferencedMetadata')
        feed_directory = Spappresourcedir.objects.create(
            ispersonal=False, collection=None, discipline=None,
        )
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(
            spappresource=feed,
            data=(
                f'<feed><item filename="test.zip" days="1" collectionid="{self.collection.id}" '
                f'userid="{self.specifyuser.id}" definition="ReferencedDwcaDefinition" '
                'metadata="ReferencedMetadata"/></feed>'
            ).encode(),
        )
        self.assertEqual(
            export_feed_resource_names(),
            frozenset(name.lower() for name in names),
        )

        for name in names:
            with self.subTest(name=name):
                with self.assertRaises(PublishingAccessDenied):
                    ensure_publishing_values(self.specifyuser, name, 'text/xml')
                self.assertEqual(self.client.post(
                    '/context/collection_resource/',
                    data={
                        'name': name, 'mimetype': 'text/xml',
                        'metadata': '', 'data': '<xml/>',
                    },
                    content_type='application/json',
                ).status_code, 403)

                shadow = Spappresource.objects.create(
                    spappresourcedir=self.directory, specifyuser=self.specifyuser,
                    level=0, name=name, mimetype='text/xml',
                )
                Spappresourcedata.objects.create(spappresource=shadow, data=b'<shadow/>')
                self.assertFalse(
                    filter_publishing_resources(
                        Spappresource.objects.filter(pk=shadow.pk), self.specifyuser
                    ).exists()
                )
                self.assertEqual(
                    self.client.get(f'/api/specify/spappresource/{shadow.id}/').status_code,
                    403,
                )
                with self.assertRaises(PublishingAccessDenied):
                    get_feed_app_resource(self.collection, self.specifyuser, name)

    def test_feed_referenced_names_use_python_normalization_for_access_and_deletion(self):
        feed_directory = Spappresourcedir.objects.create(
            ispersonal=False, collection=None, discipline=None,
        )
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(
            spappresource=feed,
            data=b'<feed><item definition="OfficeMetadata" metadata="FeedMetadata"/></feed>',
        )

        directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        resource = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name='OﬃceMetadata', mimetype='text/xml',
        )
        data = Spappresourcedata.objects.create(spappresource=resource, data=b'<metadata/>')

        self.assertFalse(
            filter_publishing_resources(
                Spappresource.objects.filter(pk=resource.pk), self.specifyuser
            ).exists()
        )
        self.assertEqual(
            self.client.get(f'/api/specify/spappresource/{resource.id}/').status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f'/api/specify/spappresourcedata/{data.id}/').status_code,
            403,
        )
        response = self.client.delete(
            f'/api/specify/spappresourcedir/{directory.id}/?version={directory.version}',
        )
        self.assertEqual(response.status_code, 403, response.content)
        self.assertTrue(Spappresource.objects.filter(pk=resource.pk).exists())
        self.assertTrue(Spappresourcedata.objects.filter(pk=data.pk).exists())

    def test_export_feed_writes_reject_empty_or_malformed_xml(self):
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        resource, data = self.resources[0]
        invalid_data_values = (
            '',
            '<feed>',
            '<!DOCTYPE feed [<!ENTITY name "blocked">]><feed><item definition="&name;"/></feed>',
            '<?xml version="1.0" encoding="invalid-codec"?><feed><item/></feed>',
            '<?xml version="1.0" encoding="utf-32"?><feed><item/></feed>',
        )
        for invalid_data in invalid_data_values:
            with self.subTest(data=invalid_data):
                counts = (
                    Spappresource.objects.count(),
                    Spappresourcedata.objects.count(),
                    Spappresourcedir.objects.count(),
                )
                response = self.client.post(
                    '/context/collection_resource/',
                    data={
                        'name': 'ExportFeed', 'mimetype': 'text/xml',
                        'metadata': '', 'data': invalid_data,
                    },
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                self.assertEqual(response.content, b'Invalid export feed data')
                self.assertEqual(
                    (
                        Spappresource.objects.count(),
                        Spappresourcedata.objects.count(),
                        Spappresourcedir.objects.count(),
                    ),
                    counts,
                )
                response = self.client.put(
                    f'/context/collection_resource/{resource.id}/',
                    data={
                        'name': 'ExportFeed', 'mimetype': 'text/xml',
                        'metadata': '', 'data': invalid_data,
                    },
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                self.assertEqual(response.content, b'Invalid export feed data')
                data.refresh_from_db()
                self.assertEqual(bytes(data.data), b'<xml/>')

                response = self.client.put(
                    f'/api/specify/spappresourcedata/{data.id}/',
                    data={'version': data.version, 'data': invalid_data},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                self.assertEqual(response.content, b'Invalid export feed data')
                data.refresh_from_db()
                self.assertEqual(bytes(data.data), b'<xml/>')

        with self.assertRaises(InvalidExportFeedException):
            validate_export_feed_data('ExportFeed', '<feed>')

        common_directory = Spappresourcedir.objects.create(ispersonal=False)
        common_feed = Spappresource.objects.create(
            spappresourcedir=common_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(spappresource=common_feed, data=b'<feed>')
        with self.assertLogs('specifyweb.backend.context.publishing_permissions', level='WARNING'):
            self.assertEqual(export_feed_resource_names(), frozenset())

    def test_admin_can_save_empty_feed_without_disabling_rss(self):
        admin_policy = UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        common = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=common, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        feed_data = Spappresourcedata.objects.create(
            spappresource=feed,
            data=b'<feed><item definition="Other" metadata="Metadata"/></feed>',
        )
        empty_feed = '<feed><title>Empty publication set</title><language>en</language></feed>'
        response = self.client.put(
            f'/api/specify/spappresourcedata/{feed_data.id}/',
            data={'version': feed_data.version, 'data': empty_feed},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        feed_data.refresh_from_db()
        self.assertEqual(bytes(feed_data.data), empty_feed.encode())
        self.assertEqual(export_feed_resource_names(for_write=True), frozenset())

        response = self.client.get('/export/rss/')
        self.assertEqual(response.status_code, 200, response.content)
        channel = ElementTree.fromstring(response.content).find('channel')
        self.assertIsNotNone(channel)
        self.assertEqual(channel.findtext('title'), 'Empty publication set')
        self.assertEqual(channel.findall('item'), [])

        with TemporaryDirectory() as directory, \
             patch('specifyweb.backend.export.feed.FEED_DIR', directory), \
             patch('specifyweb.backend.export.feed.make_dwca') as make_dwca:
            update_feed(force=True)
            make_dwca.assert_not_called()
            self.assertEqual(list(Path(directory).iterdir()), [])

        collection_feed, collection_data = self.resources[0]
        payload = {'name': 'ExportFeed', 'mimetype': 'text/xml', 'metadata': '', 'data': '<feed/>'}
        response = self.client.put(
            f'/context/collection_resource/{collection_feed.id}/',
            data=payload, content_type='application/json',
        )
        self.assertEqual(response.status_code, 204, response.content)
        collection_data.refresh_from_db()
        self.assertEqual(bytes(collection_data.data), b'<feed/>')
        response = self.client.post(
            '/context/collection_resource/', data=payload, content_type='application/json',
        )
        self.assertEqual(response.status_code, 201, response.content)

        admin_policy.delete()
        ordinary, _ = self.resources[2]
        response = self.client.put(
            f'/api/specify/spappresource/{ordinary.id}/',
            data={'version': ordinary.version, 'name': 'Updated ordinary resource'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)

    def test_invalid_stored_feed_allows_reads_but_requires_admin_to_repair(self):
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        feed_data = Spappresourcedata.objects.create(
            spappresource=feed, data=b'<feed><item definition="Other"/>',
        )
        ordinary, ordinary_data = self.resources[2]
        with self.assertLogs('specifyweb.backend.context.publishing_permissions', level='WARNING'):
            for url in (
                f'/api/specify/spappresource/{ordinary.id}/',
                f'/api/specify/spappresourcedata/{ordinary_data.id}/',
                f'/context/collection_resource/{ordinary.id}/',
            ):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 200, response.content)
            response = self.client.get('/api/specify/spappresource/', {'domainfilter': 'false'})
            self.assertEqual(response.status_code, 200, response.content)
            ids = {item['id'] for item in response.json()['objects']}
            self.assertIn(ordinary.id, ids)
            self.assertNotIn(feed.id, ids)
            self.assertNotIn(self.resources[1][0].id, ids)
            for resource, data in self.resources[:2]:
                self.assertEqual(self.client.get(
                    f'/api/specify/spappresource/{resource.id}/'
                ).status_code, 403)
                self.assertEqual(self.client.get(
                    f'/api/specify/spappresourcedata/{data.id}/'
                ).status_code, 403)
            response = self.client.put(
                f'/api/specify/spappresource/{ordinary.id}/',
                data={'version': ordinary.version, 'name': 'Changed'},
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 403)
            self.assertIn(b'administrator must repair', response.content)
            self.assertEqual(self.client.put(
                f'/api/specify/spappresourcedata/{ordinary_data.id}/',
                data={'version': ordinary_data.version, 'data': '<changed/>'},
                content_type='application/json',
            ).status_code, 403)
            self.assertEqual(self.client.delete(
                f'/api/specify/spappresource/{ordinary.id}/?version={ordinary.version}',
            ).status_code, 403)
            self.assertEqual(self.client.post(
                '/context/collection_resource/',
                data={'name': 'New', 'mimetype': 'text/xml', 'metadata': '', 'data': '<xml/>'},
                content_type='application/json',
            ).status_code, 403)
            self.assertEqual(self.client.put(
                f'/context/collection_resource/{ordinary.id}/',
                data={'name': 'Other', 'mimetype': 'text/xml', 'metadata': '', 'data': '<changed/>'},
                content_type='application/json',
            ).status_code, 403)
            self.assertEqual(self.client.delete(
                f'/context/collection_resource/{ordinary.id}/',
            ).status_code, 403)
            viewset = Spviewsetobj.objects.create(
                spappresourcedir=self.directory, level=0, name='Form',
            )
            ordinary_data.spviewsetobj = viewset
            ordinary_data.save()
            self.assertEqual(self.client.delete(
                f'/api/specify/spviewsetobj/{viewset.id}/?version={viewset.version}',
            ).status_code, 403)
            self.assertTrue(Spviewsetobj.objects.filter(pk=viewset.id).exists())

        ordinary.refresh_from_db()
        ordinary_data.refresh_from_db()
        self.assertEqual(ordinary.name, 'Other')
        self.assertEqual(bytes(ordinary_data.data), b'<xml/>')

        policy = UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        response = self.client.put(
            f'/api/specify/spappresourcedata/{feed_data.id}/',
            data={'version': feed_data.version, 'data': '<feed><item definition="Other"/></feed>'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        policy.delete()
        self.assertEqual(self.client.get(
            f'/api/specify/spappresource/{ordinary.id}/'
        ).status_code, 403)

    def test_database_equivalent_export_feed_names_are_protected_and_resolved(self):
        for name in ('ExportFeed ', 'ÉxportFeed', 'ÉxportFeed '):
            with self.subTest(name=name):
                directory = Spappresourcedir.objects.create(
                    ispersonal=False, collection=None, discipline=None,
                )
                resource = Spappresource.objects.create(
                    spappresourcedir=directory, specifyuser=self.specifyuser,
                    level=0, name=name, mimetype='text/xml',
                )
                data = Spappresourcedata.objects.create(
                    spappresource=resource,
                    data=b'<feed><item definition="FeedDefinition" metadata="FeedMetadata"/></feed>',
                )
                self.assertTrue(is_publishing_resource(name, 'text/xml'))
                self.assertTrue(
                    Spappresource.objects.filter(pk=resource.pk)
                    .filter(publishing_resources_q()).exists()
                )
                with patch(
                    'specifyweb.backend.context.app_resource.get_app_resource_dirs_for_level',
                    return_value=Spappresourcedir.objects.filter(pk=directory.pk),
                ):
                    resolved = get_app_resource_from_db(None, None, 'Common', 'ExportFeed')
                self.assertIsNotNone(resolved)
                self.assertEqual(resolved[2], resource.id)
                self.assertEqual(
                    self.client.get(f'/api/specify/spappresource/{resource.id}/').status_code,
                    403,
                )
                data.delete()
                resource.delete()
                directory.delete()

    def test_non_admin_cannot_read_or_modify_publishing_resources(self):
        for resource, data in self.resources[:2]:
            with self.subTest(resource=resource.name):
                for url in (
                    f'/api/specify/spappresource/{resource.id}/',
                    f'/api/specify/spappresourcedata/{data.id}/',
                    f'/context/collection_resource/{resource.id}/',
                    f'/specify/resources/app-resource/{resource.id}/',
                    f'/specify/overlay/resources/app-resource/{resource.id}/',
                    f'/specify/appresources/{resource.id}/',
                ):
                    self.assertEqual(self.client.get(url).status_code, 403, url)
                self.assertEqual(self.client.put(
                    f'/api/specify/spappresource/{resource.id}/',
                    data={'version': resource.version, 'name': 'Changed'},
                    content_type='application/json',
                ).status_code, 403)
                self.assertEqual(self.client.put(
                    f'/api/specify/spappresourcedata/{data.id}/',
                    data={'version': data.version, 'data': '<changed/>'},
                    content_type='application/json',
                ).status_code, 403)
                self.assertEqual(self.client.delete(
                    f'/api/specify/spappresource/{resource.id}/?version={resource.version}',
                ).status_code, 403)
        other, _ = self.resources[2]
        self.assertEqual(self.client.get(f'/api/specify/spappresource/{other.id}/').status_code, 200)
        self.assertEqual(self.client.get('/context/app.resource', {'name': 'ExportFeed'}).status_code, 403)
        self.assertEqual(self.client.post('/export/make_dwca/').status_code, 403)
        self.assertEqual(self.client.get('/specify/overlay/make-dwca/').status_code, 403)

    def test_publishing_directory_deletion_requires_admin(self):
        resource, data = self.resources[0]
        with transaction.atomic():
            response = self.client.delete(
                f'/api/specify/spappresourcedir/{self.directory.id}/?version={self.directory.version}',
            )
            self.assertEqual(response.status_code, 403, response.content)
            self.directory.refresh_from_db()
            self.assertEqual(self.directory.version, 0)
            self.assertTrue(Spappresource.objects.filter(pk=resource.id).exists())
            self.assertTrue(Spappresourcedata.objects.filter(pk=data.id).exists())

        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        response = self.client.delete(
            f'/api/specify/spappresourcedir/{self.directory.id}/?version={self.directory.version}',
        )
        self.assertEqual(response.status_code, 204, response.content)
        self.assertFalse(Spappresource.objects.filter(pk=resource.id).exists())
        self.assertFalse(Spappresourcedata.objects.filter(pk=data.id).exists())

    def test_publishing_directory_scope_cannot_be_changed_by_non_admin(self):
        response = self.client.put(
            f'/api/specify/spappresourcedir/{self.directory.id}/',
            data={'version': self.directory.version, 'usertype': 'Changed'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 403, response.content)
        self.directory.refresh_from_db()
        self.assertIsNone(self.directory.usertype)

        ordinary_directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        response = self.client.put(
            f'/api/specify/spappresourcedir/{ordinary_directory.id}/',
            data={'version': ordinary_directory.version, 'usertype': 'Changed'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200, response.content)
        ordinary_directory.refresh_from_db()
        self.assertEqual(ordinary_directory.usertype, 'Changed')

    def test_parent_deletion_cannot_cascade_to_publishing_data(self):
        viewset = Spviewsetobj.objects.create(
            spappresourcedir=self.directory, level=0, name='Form',
        )
        resource, data = self.resources[0]
        Spappresourcedata.objects.filter(pk=data.id).update(spviewsetobj=viewset)
        with transaction.atomic():
            response = self.client.delete(
                f'/api/specify/spviewsetobj/{viewset.id}/?version={viewset.version}',
            )
            self.assertEqual(response.status_code, 403, response.content)
            self.assertTrue(Spviewsetobj.objects.filter(pk=viewset.id).exists())
            self.assertTrue(Spappresourcedata.objects.filter(pk=data.id).exists())

        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        response = self.client.delete(
            f'/api/specify/spviewsetobj/{viewset.id}/?version={viewset.version}',
        )
        self.assertEqual(response.status_code, 204, response.content)
        self.assertTrue(Spappresource.objects.filter(pk=resource.id).exists())
        self.assertFalse(Spappresourcedata.objects.filter(pk=data.id).exists())

    def test_parent_deletion_cannot_cascade_to_publishing_resource(self):
        owner = Specifyuser.objects.create(name='other-owner', password='unused')
        directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline,
            specifyuser=owner, ispersonal=True,
        )
        resource = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=owner,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        data = Spappresourcedata.objects.create(spappresource=resource, data=b'protected')
        with transaction.atomic():
            response = self.client.delete(
                f'/api/specify/specifyuser/{owner.id}/?version={owner.version}',
            )
            self.assertEqual(response.status_code, 403, response.content)
            self.assertTrue(Specifyuser.objects.filter(pk=owner.id).exists())
            self.assertTrue(Spappresource.objects.filter(pk=resource.id).exists())
            self.assertTrue(Spappresourcedata.objects.filter(pk=data.id).exists())

    def test_non_admin_can_delete_parents_with_only_ordinary_resources(self):
        directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        resource = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name='Ordinary', mimetype='text/xml',
        )
        data = Spappresourcedata.objects.create(spappresource=resource, data=b'ordinary')
        response = self.client.delete(
            f'/api/specify/spappresourcedir/{directory.id}/?version={directory.version}',
        )
        self.assertEqual(response.status_code, 204, response.content)
        self.assertFalse(Spappresource.objects.filter(pk=resource.id).exists())
        self.assertFalse(Spappresourcedata.objects.filter(pk=data.id).exists())

        viewset = Spviewsetobj.objects.create(
            spappresourcedir=self.directory, level=0, name='Ordinary Form',
        )
        ordinary, ordinary_data = self.resources[2]
        Spappresourcedata.objects.filter(pk=ordinary_data.id).update(spviewsetobj=viewset)
        response = self.client.delete(
            f'/api/specify/spviewsetobj/{viewset.id}/?version={viewset.version}',
        )
        self.assertEqual(response.status_code, 204, response.content)
        self.assertTrue(Spappresource.objects.filter(pk=ordinary.id).exists())
        self.assertFalse(Spappresourcedata.objects.filter(pk=ordinary_data.id).exists())

    def test_non_admin_listings_exclude_publishing_resources(self):
        viewset = Spviewsetobj.objects.create(
            spappresourcedir=self.directory, level=0, name='Form',
        )
        viewset_data = Spappresourcedata.objects.create(spviewsetobj=viewset, data=b'<views/>')
        response = self.client.get('/api/specify/spappresource/', {'domainfilter': 'false'})
        self.assertEqual(response.status_code, 200)
        ids = {item['id'] for item in response.json()['objects']}
        self.assertIn(self.resources[2][0].id, ids)
        self.assertTrue(ids.isdisjoint(resource.id for resource, _ in self.resources[:2]))
        response = self.client.get('/api/specify/spappresourcedata/', {'domainfilter': 'false'})
        self.assertEqual(response.status_code, 200)
        ids = {item['id'] for item in response.json()['objects']}
        self.assertIn(self.resources[2][1].id, ids)
        self.assertIn(viewset_data.id, ids)
        self.assertTrue(ids.isdisjoint(data.id for _, data in self.resources[:2]))
        response = self.client.get('/api/specify_rows/spappresourcedata/', {
            'fields': 'id,data', 'domainfilter': 'false',
        })
        self.assertEqual(response.status_code, 200)
        row_ids = {row[0] for row in response.json()}
        self.assertIn(viewset_data.id, row_ids)
        self.assertTrue(row_ids.isdisjoint(data.id for _, data in self.resources[:2]))
        report = Spreport.objects.create(
            name='Publishing resource report',
            appresource=self.resources[0][0],
            specifyuser=self.specifyuser,
        )
        response = self.client.get('/api/specify_rows/spreport/', {
            'fields': 'appresource', 'domainfilter': 'false',
        })
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn([self.resources[0][0].id], response.json())
        self.assertTrue(Spreport.objects.filter(pk=report.pk).exists())
        self.assertEqual(self.client.get('/api/specify_rows/spreport/', {
            'fields': 'appresource__name', 'domainfilter': 'false',
        }).status_code, 400)
        self.assertEqual(self.client.get('/api/specify_rows/spappresourcedir/', {
            'fields': 'sppersistedappresources__name', 'domainfilter': 'false',
        }).status_code, 400)

    def test_non_admin_cannot_create_or_reclassify_publishing_resources(self):
        resource_count = Spappresource.objects.count()
        data_count = Spappresourcedata.objects.count()
        directory_count = Spappresourcedir.objects.count()
        other, _ = self.resources[2]
        ordinary_data = self.resources[2][1]
        other_state = (
            other.name, other.mimetype, other.metadata, other.level,
            other.spappresourcedir_id, other.specifyuser_id, other.version,
        )
        ordinary_data_state = (
            bytes(ordinary_data.data), ordinary_data.spappresource_id,
            ordinary_data.version,
        )

        def assert_database_unchanged():
            self.assertEqual(Spappresource.objects.count(), resource_count)
            self.assertEqual(Spappresourcedata.objects.count(), data_count)
            self.assertEqual(Spappresourcedir.objects.count(), directory_count)
            other.refresh_from_db()
            self.assertEqual(
                (
                    other.name, other.mimetype, other.metadata, other.level,
                    other.spappresourcedir_id, other.specifyuser_id, other.version,
                ),
                other_state,
            )
            ordinary_data.refresh_from_db()
            self.assertEqual(
                (
                    bytes(ordinary_data.data), ordinary_data.spappresource_id,
                    ordinary_data.version,
                ),
                ordinary_data_state,
            )

        for name, mimetype in (
            ('ExportFeed', 'text/xml'),
            ('Definition', 'application/vnd.specify.dwca+xml'),
        ):
            with self.subTest(name=name):
                payload = {
                    'name': name, 'mimetype': mimetype, 'level': 0,
                    'spappresourcedir': f'/api/specify/spappresourcedir/{self.directory.id}/',
                    'specifyuser': f'/api/specify/specifyuser/{self.specifyuser.id}/',
                }
                self.assertEqual(self.client.post(
                    '/api/specify/spappresource/', data=payload,
                    content_type='application/json',
                ).status_code, 403)
                assert_database_unchanged()
                self.assertEqual(self.client.post(
                    '/context/collection_resource/',
                    data={'name': name, 'mimetype': mimetype, 'metadata': '', 'data': '<xml/>'},
                    content_type='application/json',
                ).status_code, 403)
                assert_database_unchanged()
                self.assertEqual(self.client.get(
                    '/specify/resources/app-resource/new/',
                    {'name': name, 'mimeType': mimetype},
                ).status_code, 403)
                assert_database_unchanged()
                self.assertEqual(self.client.put(
                    f'/api/specify/spappresource/{other.id}/',
                    data={'version': other.version, 'name': name, 'mimetype': mimetype},
                    content_type='application/json',
                ).status_code, 403)
                assert_database_unchanged()
        restricted, _ = self.resources[0]
        self.assertEqual(self.client.put(
            f'/api/specify/spappresourcedata/{ordinary_data.id}/',
            data={
                'version': ordinary_data.version,
                'spappresource': f'/api/specify/spappresource/{restricted.id}/',
            }, content_type='application/json',
        ).status_code, 403)
        assert_database_unchanged()

    def test_resource_creation_rejects_client_assigned_ids(self):
        protected_resource, protected_data = self.resources[0]
        for model, protected, payload in (
            ('spappresource', protected_resource, {
                'name': 'New', 'mimetype': 'text/xml', 'level': 0,
                'spappresourcedir': f'/api/specify/spappresourcedir/{self.directory.id}/',
                'specifyuser': f'/api/specify/specifyuser/{self.specifyuser.id}/',
            }),
            ('spappresourcedata', protected_data, {
                'data': 'replacement',
            }),
        ):
            for ids in ({'id': protected.id}, {'ID': 1000000000}, {'id': None, 'ID': protected.id}):
                with self.subTest(model=model, ids=ids), transaction.atomic():
                    response = self.client.post(
                        f'/api/specify/{model}/', data={**payload, **ids},
                        content_type='application/json',
                    )
                    self.assertEqual(response.status_code, 400, response.content)
                    protected.refresh_from_db()
                    if model == 'spappresource':
                        self.assertEqual(protected.name, 'ExportFeed')
                    else:
                        self.assertEqual(bytes(protected.data), b'<xml/>')

    def test_directory_writes_reject_assigned_or_conflicting_ids(self):
        ordinary = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        child = Spappresource.objects.create(
            spappresourcedir=ordinary, specifyuser=self.specifyuser,
            level=0, name='Ordinary', mimetype='text/xml',
        )
        for admin in (False, True):
            if admin:
                UserPolicy.objects.create(
                    specifyuser=self.specifyuser, collection=None, resource='%', action='%',
                )
            for ids in (
                {'id': self.directory.id}, {'ID': 1000000000},
                {'id': None, 'ID': self.directory.id},
            ):
                with self.subTest(admin=admin, method='post', ids=ids), transaction.atomic():
                    directory_count = Spappresourcedir.objects.count()
                    response = self.client.post(
                        '/api/specify/spappresourcedir/',
                        data={'ispersonal': False, **ids}, content_type='application/json',
                    )
                    self.assertEqual(response.status_code, 400, response.content)
                    self.assertEqual(Spappresourcedir.objects.count(), directory_count)
            for ids in (
                {'id': self.directory.id}, {'ID': None},
                {'id': ordinary.id, 'ID': self.directory.id},
                {'id': 'invalid'}, {'id': True}, {'id': 1.5},
            ):
                with self.subTest(admin=admin, method='put', ids=ids), transaction.atomic():
                    response = self.client.put(
                        f'/api/specify/spappresourcedir/{ordinary.id}/',
                        data={'version': ordinary.version, 'usertype': 'Changed', **ids},
                        content_type='application/json',
                    )
                    self.assertEqual(response.status_code, 400, response.content)
                    ordinary.refresh_from_db()
                    child.refresh_from_db()
                    self.resources[0][0].refresh_from_db()
                    self.assertIsNone(ordinary.usertype)
                    self.assertEqual(child.spappresourcedir_id, ordinary.id)
                    self.assertEqual(
                        self.resources[0][0].spappresourcedir_id, self.directory.id,
                    )
            if admin:
                response = self.client.put(
                    f'/api/specify/spappresourcedir/{self.directory.id}/',
                    data={'version': self.directory.version, 'id': self.directory.id},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 200, response.content)

    def test_directory_writes_accept_generated_and_matching_ids(self):
        for payload in ({'ispersonal': False}, {'id': None, 'ispersonal': False}):
            with self.subTest(payload=payload):
                response = self.client.post(
                    '/api/specify/spappresourcedir/',
                    data=payload, content_type='application/json',
                )
                self.assertEqual(response.status_code, 201, response.content)
                directory = Spappresourcedir.objects.get(pk=response.json()['id'])
                Spappresource.objects.create(
                    spappresourcedir=directory, specifyuser=self.specifyuser,
                    level=0, name='Ordinary', mimetype='text/xml',
                )
                for id_field in ({'id': str(directory.id)}, {}):
                    response = self.client.put(
                        f'/api/specify/spappresourcedir/{directory.id}/',
                        data={'version': directory.version, **id_field},
                        content_type='application/json',
                    )
                    self.assertEqual(response.status_code, 200, response.content)
                    directory.refresh_from_db()

    def test_directory_id_validation_precedes_field_and_publishing_checks(self):
        ordinary = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        with patch('specifyweb.specify.api.crud.handle_fk_fields') as handle_fields, \
             patch('specifyweb.specify.api.crud.ensure_publishing_access') as check_access:
            response = self.client.post(
                '/api/specify/spappresourcedir/', data={'id': self.directory.id},
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400, response.content)
            response = self.client.put(
                f'/api/specify/spappresourcedir/{ordinary.id}/',
                data={'id': self.directory.id, 'version': ordinary.version},
                content_type='application/json',
            )
            self.assertEqual(response.status_code, 400, response.content)
            handle_fields.assert_not_called()
            check_access.assert_not_called()

    def test_resource_updates_reject_conflicting_ids(self):
        for model, index, change in (
            ('spappresource', 0, {'name': 'Changed'}),
            ('spappresourcedata', 1, {'data': 'replacement'}),
        ):
            protected = self.resources[0][index]
            ordinary = self.resources[2][index]
            for ids in (
                {'id': protected.id}, {'ID': None}, {'id': ordinary.id, 'ID': protected.id},
                {'id': 'invalid'}, {'id': True}, {'id': 1.5},
            ):
                with self.subTest(model=model, ids=ids), transaction.atomic():
                    response = self.client.put(
                        f'/api/specify/{model}/{ordinary.id}/',
                        data={'version': ordinary.version, **change, **ids},
                        content_type='application/json',
                    )
                    self.assertEqual(response.status_code, 400, response.content)
                    protected.refresh_from_db()
                    ordinary.refresh_from_db()
                    if model == 'spappresource':
                        self.assertEqual(protected.name, 'ExportFeed')
                        self.assertEqual(ordinary.name, 'Other')
                    else:
                        self.assertEqual(bytes(protected.data), b'<xml/>')
                        self.assertEqual(bytes(ordinary.data), b'<xml/>')

    def test_resource_writes_accept_generated_and_matching_ids(self):
        for model, index, payload in (
            ('spappresource', 0, {
                'name': 'New', 'mimetype': 'text/xml', 'level': 0,
                'spappresourcedir': f'/api/specify/spappresourcedir/{self.directory.id}/',
                'specifyuser': f'/api/specify/specifyuser/{self.specifyuser.id}/',
            }),
            ('spappresourcedata', 1, {'data': 'new data'}),
        ):
            with self.subTest(model=model):
                response = self.client.post(
                    f'/api/specify/{model}/', data=payload, content_type='application/json',
                )
                self.assertEqual(response.status_code, 201, response.content)
                self.assertIsNotNone(response.json()['id'])
                ordinary = self.resources[2][index]
                response = self.client.put(
                    f'/api/specify/{model}/{ordinary.id}/',
                    data={'id': str(ordinary.id), 'version': ordinary.version},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 200, response.content)
                ordinary.refresh_from_db()
                response = self.client.put(
                    f'/api/specify/{model}/{ordinary.id}/',
                    data={'version': ordinary.version}, content_type='application/json',
                )
                self.assertEqual(response.status_code, 200, response.content)

    def test_resource_id_validation_precedes_field_and_publishing_checks(self):
        for model, index in (('spappresource', 0), ('spappresourcedata', 1)):
            protected = self.resources[0][index]
            ordinary = self.resources[2][index]
            with self.subTest(model=model), \
                 patch('specifyweb.specify.api.crud.handle_fk_fields') as handle_fields, \
                 patch('specifyweb.specify.api.crud.ensure_publishing_access') as check_access:
                response = self.client.post(
                    f'/api/specify/{model}/', data={'id': protected.id},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                response = self.client.put(
                    f'/api/specify/{model}/{ordinary.id}/',
                    data={'id': protected.id, 'version': ordinary.version},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                handle_fields.assert_not_called()
                check_access.assert_not_called()

    def test_admin_resource_writes_reject_assigned_or_conflicting_ids(self):
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        for model, index in (('spappresource', 0), ('spappresourcedata', 1)):
            protected = self.resources[0][index]
            ordinary = self.resources[2][index]
            with self.subTest(model=model):
                response = self.client.post(
                    f'/api/specify/{model}/', data={'id': protected.id},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                response = self.client.put(
                    f'/api/specify/{model}/{ordinary.id}/',
                    data={'id': protected.id, 'version': ordinary.version},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 400, response.content)
                response = self.client.put(
                    f'/api/specify/{model}/{protected.id}/',
                    data={'id': protected.id, 'version': protected.version},
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 200, response.content)

    def test_admin_can_access_publishing_resources(self):
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        for resource, data in self.resources[:2]:
            with self.subTest(resource=resource.name):
                self.assertEqual(self.client.get(f'/api/specify/spappresource/{resource.id}/').status_code, 200)
                self.assertEqual(self.client.get(f'/api/specify/spappresourcedata/{data.id}/').status_code, 200)
                with patch(
                    'specifyweb.frontend.templatetags.script_manifest.open',
                    mock_open(read_data='{"main.js": "/static/js/main.js"}'),
                ):
                    response = self.client.get(f'/specify/resources/app-resource/{resource.id}/')
                self.assertEqual(response.status_code, 200, response.content)
                response = self.client.put(
                    f'/api/specify/spappresourcedata/{data.id}/',
                    data={
                        'version': data.version,
                        'data': (
                            '<feed><item definition="Definition" metadata="FeedMetadata"/></feed>'
                            if resource.name == 'ExportFeed' else '<updated/>'
                        ),
                    },
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 200, response.content)
                data.refresh_from_db()
                self.assertEqual(
                    bytes(data.data),
                    (
                        b'<feed><item definition="Definition" metadata="FeedMetadata"/></feed>'
                        if resource.name == 'ExportFeed' else b'<updated/>'
                    ),
                )

    def test_publishing_list_checks_admin_once_per_request(self):
        original_is_admin = Specifyuser.is_admin
        with patch.object(
            Specifyuser, 'is_admin', autospec=True,
            side_effect=lambda user: original_is_admin(user),
        ) as is_admin:
            for admin in (False, True):
                if admin:
                    UserPolicy.objects.create(
                        specifyuser=self.specifyuser, collection=None, resource='%', action='%',
                    )
                for model, index in (('spappresource', 0), ('spappresourcedata', 1)):
                    with self.subTest(admin=admin, model=model):
                        is_admin.reset_mock()
                        response = self.client.get(f'/api/specify/{model}/', {'domainfilter': 'false'})
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(is_admin.call_count, 1)
                        visible = self.resources if admin else self.resources[2:]
                        self.assertEqual(
                            {item['id'] for item in response.json()['objects']},
                            {pair[index].id for pair in visible},
                        )
