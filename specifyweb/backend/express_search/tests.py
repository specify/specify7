"""
Tests for express search, focusing on synonymy-related searches.

These tests verify the fix for issue #6783: Simple Search Returns All
Synonymized Taxon Records.

Root cause: When a related search (e.g., SynonymCollObjs) has an exclude
filter whose QueryFieldSpec matches the primary field's QueryFieldSpec,
using implicit_or=True in build_query causes those predicates to be OR'd
instead of AND'd. This means the WHERE clause becomes:

    WHERE (taxon.id IN (matching_ids) OR NOT (taxon.id = preferred.id))

instead of the correct:

    WHERE taxon.id IN (matching_ids) AND NOT (taxon.id = preferred.id)

The OR version returns ALL synonymized records regardless of the search
term, because NOT (taxon.id = preferred.id) is true for every synonymized
record.

Fix: Use implicit_or=False in build_related_query so all predicates are
AND'd together.
"""

import json
from unittest.mock import MagicMock, patch
from django.test import RequestFactory, SimpleTestCase, TestCase
from specifyweb.backend.express_search.config_views import config_api
from specifyweb.backend.express_search.related import RelatedSearch
from specifyweb.backend.express_search.views import get_express_search_config
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.specify.models import (
    Collection, Collectionobject, Collectionreltype, Discipline, Taxon, Taxontreedef, Taxontreedefitem,
)


class ExpressSearchConfigTests(TestCase):
    def setUp(self):
        self.factory = RequestFactory()
        self.user = MagicMock()
        self.user.id = 1
        self.user.name = "testuser"
        self.user.usertype = "manager"
        self.user.is_authenticated = True

        self.collection = MagicMock()
        self.collection.id = 1
        self.collection.discipline = MagicMock()

    @patch('specifyweb.backend.express_search.config_views.has_table_permission', return_value=True)
    @patch('specifyweb.backend.express_search.config_views.get_express_search_config_str')
    @patch('specifyweb.backend.express_search.config_views._get_schema_metadata')
    def test_get_config(self, mock_schema, mock_get_xml, mock_has_table_permission):
        # Mocking the XML response
        mock_get_xml.return_value = '<?xml version="1.0" encoding="UTF-8"?><search><tables><searchtable><tableName>CollectionObject</tableName><displayOrder>0</displayOrder><searchFields><searchfield><fieldName>catalogNumber</fieldName><order>0</order></searchfield></searchFields></searchtable></tables></search>'
        mock_schema.return_value = []

        request = self.factory.get('/express_search/config/')
        request.specify_collection = self.collection
        request.specify_user = self.user
        request.user = self.user

        response = config_api(request)
        self.assertEqual(response.status_code, 200)

        data = json.loads(response.content)
        self.assertIn('config', data)
        self.assertEqual(data['config']['tables'][0]['tableName'], 'CollectionObject')

    @patch('specifyweb.backend.express_search.config_views._save_express_search_config')
    def test_put_config(self, mock_save):
        config_data = {
            "tables": [
                {
                    "tableName": "CollectionObject",
                    "displayOrder": 0,
                    "searchFields": [
                        {"fieldName": "catalogNumber", "order": 0, "inUse": True}
                    ],
                    "displayFields": [
                        {"fieldName": "catalogNumber", "inUse": True}
                    ]
                }
            ],
            "relatedQueries": []
        }

        request = self.factory.put(
            '/express_search/config/',
            data=json.dumps(config_data),
            content_type='application/json'
        )
        request.specify_collection = self.collection
        request.specify_user = self.user
        request.user = self.user

        response = config_api(request)
        self.assertEqual(response.status_code, 200)

        # Verify that _save_express_search_config was called with XML
        args, _ = mock_save.call_args
        xml_str = args[2]
        self.assertIn('<tableName>CollectionObject</tableName>', xml_str)
        self.assertIn('<fieldName>catalogNumber</fieldName>', xml_str)

    def test_put_invalid_json(self):
        request = self.factory.put(
            '/express_search/config/',
            data="not json",
            content_type='application/json'
        )
        request.specify_collection = self.collection
        request.specify_user = self.user
        request.user = self.user

        response = config_api(request)
        self.assertEqual(response.status_code, 400)
        data = json.loads(response.content)
        self.assertEqual(data.get('error'), 'Invalid JSON')


class ExpressSearchResourceTests(SimpleTestCase):
    @patch('specifyweb.backend.express_search.views.get_app_resource')
    def test_ignores_blank_entries_in_saved_xml(self, mock_resource):
        mock_resource.return_value = ('''
            <search>
              <tables>
                <searchtable><tableName/></searchtable>
                <searchtable><tableName> </tableName></searchtable>
                <searchtable>
                  <tableName>Agent</tableName>
                  <searchFields>
                    <searchfield><fieldName/></searchfield>
                    <searchfield><fieldName>lastName</fieldName></searchfield>
                  </searchFields>
                  <displayFields>
                    <displayfield><fieldName>firstName</fieldName></displayfield>
                    <displayfield/>
                  </displayFields>
                </searchtable>
                <searchtable><tableName>Loan</tableName></searchtable>
              </tables>
              <relatedQueries>
                <relatedquery isactive="true"><id/></relatedquery>
                <relatedquery isactive="false"><id>9</id></relatedquery>
              </relatedQueries>
            </search>
        ''', 'text/xml', None)

        config = get_express_search_config(None, None)
        tables = config.findall('tables/searchtable')
        self.assertEqual([table.findtext('tableName') for table in tables], ['Agent', 'Loan'])
        self.assertEqual(
            [field.findtext('fieldName') for field in tables[0].findall('searchFields/searchfield')],
            ['lastName'],
        )
        self.assertEqual(
            [field.findtext('fieldName') for field in tables[0].findall('displayFields/displayfield')],
            ['firstName'],
        )
        self.assertEqual([query.findtext('id') for query in config.findall('relatedQueries/relatedquery')], ['9'])


class TestSynonymyPredicateGrouping(TestCase):
    """Regression test for issue #6783."""

    def test_synonym_collobj_fieldspec_collision(self):
        """SynonymCollObjs' exclude filter and primary field share the same
        fieldspec for the 'Collectionobject.determinations.taxon' definition.

        This collision causes predicates to be OR'd under implicit_or=True,
        which is the root cause of returning all synonymized records.
        """
        from specifyweb.backend.express_search.related_searches import SynonymCollObjs

        # The exclude filter's fieldspec: determinations.taxon.taxonid
        exclude_field = SynonymCollObjs.filter_fields[0]
        exclude_fs = exclude_field.fieldspec

        # The primary field for definition 'Collectionobject.determinations.taxon'
        # produces fieldspec: Collectionobject.determinations.taxon + add_id (taxonid)
        primary_fs = QueryFieldSpec.from_path(
            'Collectionobject.determinations.taxon'.split('.'), add_id=True
        )

        # These fieldspecs are equal, which means their predicates would
        # be grouped together under implicit_or=True
        self.assertEqual(
            primary_fs, exclude_fs,
            "The primary field and exclude filter share the same "
            "QueryFieldSpec. With implicit_or=True, their predicates "
            "would be incorrectly OR'd instead of AND'd."
        )

    def test_other_syns_collobj_fieldspec_collision(self):
        """OtherSynsCollObjs has the same fieldspec collision."""
        from specifyweb.backend.express_search.related_searches import OtherSynsCollObjs

        exclude_field = OtherSynsCollObjs.filter_fields[0]
        exclude_fs = exclude_field.fieldspec

        primary_fs = QueryFieldSpec.from_path(
            'Collectionobject.determinations.preferredtaxon.acceptedchildren'.split('.'),
            add_id=True
        )

        self.assertEqual(
            primary_fs, exclude_fs,
            "OtherSynsCollObjs has the same fieldspec collision."
        )

    def test_build_related_query_uses_implicit_or_false(self):
        """Verify that build_related_query passes implicit_or=False to
        build_query, preventing predicate OR-grouping."""
        import inspect
        source = inspect.getsource(RelatedSearch.build_related_query)
        self.assertIn(
            'implicit_or=False',
            source,
            "build_related_query must use implicit_or=False to prevent "
            "OR-grouping of primary field with exclude filter predicates"
        )



class QueryCbxTests(SQLAlchemySetup):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.specifyuser)
        self.client.cookies['collection'] = str(self.collection.pk)
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        self.grant(self.collection, '/system/sp7/collection', 'access')
        self.enterContext(
            patch('specifyweb.backend.express_search.views.models.session_context',
                  side_effect=type(self).test_session_context)
        )

    def grant(self, collection, resource, action='read'):
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=collection, resource=resource, action=action,
        )

    def test_table_read_required_even_without_matches(self):
        response = self.client.get('/express_search/querycbx/agent/', {'lastname': 'Absent'})
        self.assertContains(response, '/table/agent', status_code=403)

    def test_forced_collection_requires_access_and_its_own_table_permission(self):
        other = Collection.objects.create(
            collectionname='Other', discipline=self.discipline,
            catalognumformatname='test', isembeddedcollectingevent=False,
        )
        current, target = self.collectionobjects[:2]
        Collectionobject.objects.filter(pk=current.pk).update(text1='shared')
        Collectionobject.objects.filter(pk=target.pk).update(
            text1='shared', collection=other, collectionmemberid=other.pk,
        )
        self.grant(self.collection, '/table/collectionobject')
        url = '/express_search/querycbx/collectionobject/'
        params = {'text1': 'shared', 'forcecollection': other.pk}
        self.assertEqual(self.client.get(url, {'forcecollection': 'invalid'}).status_code, 400)
        self.assertContains(self.client.get(url, params), '/system/sp7/collection', status_code=403)
        self.grant(other, '/system/sp7/collection', 'access')
        self.assertContains(self.client.get(url, params), '/table/collectionobject', status_code=403)
        self.grant(other, '/table/collectionobject')
        self.assertEqual([row['id'] for row in self.client.get(url, params).json()], [target.pk])

    def test_dependent_records_require_read_permission(self):
        self.grant(self.collection, '/table/collectionobject')
        self._create_prep_type()
        prep = self._create_prep(self.collectionobjects[0], None)
        Collectionobject.objects.filter(pk=self.collectionobjects[0].pk).update(text1='example')
        url = '/express_search/querycbx/collectionobject/'
        params = {'text1': 'example'}
        self.assertContains(self.client.get(url, params), '/table/preparation', status_code=403)
        self.grant(self.collection, '/table/preparation')
        result, = self.client.get(url, params).json()
        self.assertEqual(result['preparations'][0]['id'], prep.pk)

    def test_user_lookup_allows_name_but_rejects_private_fields(self):
        self.grant(self.collection, '/table/specifyuser')
        url = '/express_search/querycbx/specifyuser/'
        result, = self.client.get(url, {'name': self.specifyuser.name}).json()
        self.assertEqual(result['name'], self.specifyuser.name)
        self.assertNotIn('password', result)
        for key in ('password', 'Password'):
            self.assertEqual(self.client.get(url, {key: 'unused'}).status_code, 400)

    def test_host_taxon_uses_only_the_configured_discipline(self):
        discipline = Discipline.objects.create(
            name='Botany', type='botany', division=self.division, datatype=self.datatype,
            geographytreedef=self.geographytreedef, geologictimeperiodtreedef=self.geologictimeperiodtreedef,
        )
        hosts = Collection.objects.create(
            collectionname='Hosts', discipline=discipline,
            catalognumformatname='test', isembeddedcollectingevent=False,
        )
        relation = Collectionreltype.objects.create(
            name='Host', leftsidecollection=self.collection, rightsidecollection=hosts,
        )
        other_tree = Taxontreedef.objects.create(name='Plants', discipline=discipline)

        def taxon(tree, name):
            rank = Taxontreedefitem.objects.create(name='Root', rankid=0, treedef=tree)
            return Taxon.objects.create(
                name=name, fullname=name, commonname='Rose', rankid=0,
                definition=tree, definitionitem=rank, remarks='private',
            )

        local = taxon(self.taxontreedef, 'Rosa local')
        host = taxon(other_tree, 'Rosa host')
        url = '/express_search/querycbx/taxon/'
        scope = {'forcecollection': hosts.pk, 'hosttaxonrelationship': relation.pk}
        params = {**scope, 'fullname': '"Rosa h*"'}
        for table in ('collectionreltype', 'taxontreedef', 'taxontreedefitem'):
            self.grant(self.collection, f'/table/{table}')
        linked, = self.client.get('/api/specify/collectionreltype/', {
            'limit': 1, 'name': 'Host', 'leftsidecollection': self.collection.pk,
        }).json()['objects']
        self.assertEqual(linked['id'], relation.pk)
        self.assertEqual(linked['rightsidecollection'], f'/api/specify/collection/{hosts.pk}/')
        self.assertContains(self.client.get(url, params), '/table/taxon', status_code=403)
        self.grant(self.collection, '/table/taxon')
        result, = self.client.get(url, params).json()
        self.assertEqual(result, dict(id=host.pk, name='Rosa host', fullname='Rosa host', commonname='Rose'))
        self.assertEqual(self.client.get(url, {**scope, 'commonname': 'Rose'}).json(), [result])
        self.assertEqual(self.client.get(url, {**scope, 'id': host.pk}).json(), [result])
        self.assertEqual(self.client.get(url, {**scope, 'id': local.pk}).json(), [])
        self.assertEqual(self.client.get(url, {**params, 'offset': 1}).json(), [])
        self.assertEqual(self.client.get(url, {**params, 'forcecollection': self.collection.pk}).status_code, 403)
        self.assertEqual(self.client.get(url, {**params, 'remarks': 'private'}).status_code, 400)
        self.assertEqual(self.client.get(url, {'forcecollection': hosts.pk, 'fullname': 'Rosa*'}).status_code, 403)
        self.assertEqual(self.client.get('/express_search/querycbx/agent/', params).status_code, 403)
        relation.leftsidecollection = hosts
        relation.save()
        self.assertEqual(self.client.get(url, params).status_code, 403)
