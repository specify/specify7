from pathlib import Path
from unittest.mock import Mock, patch
from xml.etree import ElementTree

from django.conf import settings
from django.test import Client, SimpleTestCase

from specifyweb.backend.context.app_resource import (
    get_app_resource,
    get_data_view_queries_resource,
    merge_formatters,
)
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.specify.models import (
    Agent,
    Spappresourcedata,
    Spappresourcedir,
    Spappresource,
    Specifyuser,
)
from specifyweb.specify.tests.test_api import ApiTests


FOUND_RESOURCE = ('<resource><text>"Value"</text></resource>', "text/xml", 4)


class TestUIFormatters(ApiTests):
    def get_formatters(self):
        return get_app_resource(self.collection, self.specifyuser, 'UIFormatters')

    def add_formatters(self, xml, **scope):
        resource = Spappresource.objects.create(
            spappresourcedir=Spappresourcedir.objects.create(**scope),
            specifyuser=self.specifyuser,
            level=0,
            name='UIFormatters',
            mimetype='text/xml',
        )
        Spappresourcedata.objects.create(spappresource=resource, data=xml)
        return resource

    def test_collection_locality_formatter_keeps_catalog_number_choices(self):
        resource = self.add_formatters(
            b'''<formats>
              <format system="false" name="GridRefMGRS"
                      class="edu.ku.brc.specify.datamodel.Locality" fieldname="text3">
                <field type="regex" value="[A-Z]+" pattern="AA"/>
              </format>
            </formats>''',
            collection=self.collection,
            discipline=self.discipline,
        )
        self.client.force_login(self.specifyuser)
        self.client.cookies['collection'] = str(self.collection.id)
        response = self.client.get('/context/app.resource?name=UIFormatters')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'text/xml')
        self.assertEqual(response['X-Record-ID'], str(resource.id))
        root = ElementTree.fromstring(response.content)
        self.assertEqual(root.get('data-local-count'), '1')
        self.assertEqual(root.find('format').get('name'), 'GridRefMGRS')
        self.assertEqual(
            [fmt.get('name') for fmt in root.findall('format[@fieldname="catalogNumber"]')],
            [
                'CatalogNumber',
                'CatalogNumberAlphaNumByYear',
                'CatalogNumberNumeric',
                'CatalogNumberString',
            ],
        )
        # Backstop defines SearchDate twice. The client uses the last one.
        self.assertEqual(
            [fmt.get('partialdate') for fmt in root.findall('format[@name="SearchDate"]')],
            ['Search'],
        )

    def test_discipline_overrides_common_and_inherits_missing_defaults(self):
        resource = self.add_formatters(
            b'''<formats>
              <format name="CatalogNumber"><field type="numeric" size="6"/></format>
            </formats>''',
            discipline=self.discipline,
        )
        self.add_formatters(b'''<formats>
          <format name="CatalogNumber"><field type="regex" value="COMMON"/></format>
          <format name="AccessionNumber"><field type="regex" value="COMMON"/></format>
        </formats>''')

        data, mimetype, resource_id = self.get_formatters()

        self.assertEqual((mimetype, resource_id), ('text/xml', resource.id))
        root = ElementTree.fromstring(data)
        self.assertEqual(root.get('data-local-count'), '1')
        self.assertEqual(
            [part.get('type') for part in root.findall('format[@name="CatalogNumber"]/field')],
            ['numeric'],
        )
        self.assertEqual(
            [part.get('value') for part in root.findall('format[@name="AccessionNumber"]/field')],
            ['COMMON'],
        )
        self.assertIsNotNone(root.find('format[@name="CatalogNumberNumeric"]/external'))

    def test_collection_skips_discipline_and_invalid_common(self):
        resource = self.add_formatters(
            b'<formats><format name="Local"/></formats>',
            collection=self.collection,
            discipline=self.discipline,
        )
        self.add_formatters(
            b'<formats><format name="DisciplineOnly"/></formats>',
            discipline=self.discipline,
        )
        self.add_formatters(b'<formats>')

        data, _, resource_id = self.get_formatters()

        self.assertEqual(resource_id, resource.id)
        root = ElementTree.fromstring(data)
        self.assertIsNotNone(root.find('format[@name="Local"]'))
        self.assertIsNone(root.find('format[@name="DisciplineOnly"]'))
        self.assertIsNotNone(root.find('format[@name="CatalogNumber"]'))

    def test_empty_resource_does_not_hide_common(self):
        self.add_formatters(None, discipline=self.discipline)
        common = self.add_formatters(b'<formats><format name="Shared"/></formats>')

        data, _, resource_id = self.get_formatters()

        self.assertEqual(resource_id, common.id)
        root = ElementTree.fromstring(data)
        self.assertIsNotNone(root.find('format[@name="Shared"]'))
        self.assertIsNotNone(root.find('format[@name="CatalogNumber"]'))

    def test_default_lookups_return_unmodified_backstop(self):
        backstop = (
            Path(settings.SPECIFY_CONFIG_DIR) / 'backstop' / 'uiformatters.xml'
        ).read_text()
        self.assertEqual(self.get_formatters(), (backstop, 'text/xml', None))

        self.add_formatters(b'<formats><format name="Custom"/></formats>')
        self.assertEqual(
            get_app_resource(
                self.collection, self.specifyuser, 'UIFormatters', additional_default=True
            ),
            (backstop, 'text/xml', None),
        )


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
