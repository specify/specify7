"""
This file demonstrates writing tests using the unittest module. These will pass
when you run "manage.py test".

Replace this with more appropriate tests for your application.
"""

import json
import os
import tempfile
from collections import namedtuple
from unittest.mock import Mock, mock_open, patch
from zipfile import ZipFile
from xml.etree import ElementTree as ET

from django.test import Client, RequestFactory, TestCase

from specifyweb.backend.export.feed import update_feed
from specifyweb.backend.notifications.models import Message
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.backend.stored_queries.execution import query_to_csv
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.specify.datamodel import datamodel
from specifyweb.specify.models import (
    Spappresource,
    Spappresourcedata,
    Spappresourcedir,
)
from specifyweb.specify.tests.test_api import ApiTests

from .dwca import (
    DwCAException,
    ExportField,
    Query,
    Stanza,
    _collect_core_id,
    validate_definition,
    validate_stanzas,
)
from . import views as export_views

class SimpleTest(TestCase):
    def test_basic_addition(self):
        """
        Tests that 1 + 1 always equals 2.
        """
        self.assertEqual(1 + 1, 2)


class ForceUpdateAccessTests(ApiTests):
    def test_requires_institution_admin_even_with_feed_permission(self):
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None,
            resource='/export/feed', action='force_update',
        )
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource='/system/sp7/collection', action='access',
        )
        self.assertFalse(self.specifyuser.is_admin())
        self.client.force_login(self.specifyuser)
        with patch('specifyweb.backend.export.views.Thread') as thread:
            self.assertEqual(self.client.post('/export/force_update/').status_code, 403)
            thread.assert_not_called()
        for url in ('/specify/overlay/force-update-feed', '/specify/overlay/force-update-feed/'):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 403)

    def test_admin_can_access_page_and_update_feed(self):
        self.assertTrue(self.specifyuser.is_admin())
        self.client.force_login(self.specifyuser)
        with patch('specifyweb.backend.export.views.Thread') as thread:
            self.assertEqual(self.client.post('/export/force_update/').status_code, 200)
            thread.return_value.start.assert_called_once()
        with patch(
            'specifyweb.frontend.templatetags.script_manifest.open',
            mock_open(read_data='{"main.js": "/static/js/main.js"}'),
        ):
            response = self.client.get('/specify/overlay/force-update-feed/')
        self.assertEqual(response.status_code, 200, response.content)


class DwcaValidationTest(TestCase):
    def test_validation_errors_include_a_localization_key(self):
        for definition, key in (
            ('<invalid', 'dwcaInvalidXml'),
            ('<definition><core><queries/></core></definition>', 'dwcaMissingRowType'),
            ('<definition/>', 'dwcaOneCoreRequired'),
        ):
            with self.subTest(key=key), self.assertRaises(DwCAException) as caught:
                validate_definition(definition)
            self.assertEqual(caught.exception.data['localizationKey'], key)
            self.assertEqual(caught.exception.data['message'], str(caught.exception))

    @patch('specifyweb.backend.export.views.Thread')
    @patch('specifyweb.backend.export.views.get_app_resource')
    @patch('specifyweb.backend.export.views.check_permission_targets')
    def test_export_returns_generic_validation_error(self, _permission, get_resource, thread):
        request = RequestFactory().post('/export/make_dwca/', {'definition': 'invalid'})
        request.user = Mock(is_authenticated=True)
        request.specify_user = Mock(id=1)
        request.specify_collection = Mock(id=1)
        for definition in ('<invalid', '<definition/>'):
            with self.subTest(definition=definition):
                get_resource.return_value = (definition, None, None)
                with self.assertLogs('specifyweb.backend.export.views', level='ERROR'):
                    response = export_views.export(request)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(
                    json.loads(response.content),
                    {
                        'exception': 'DwCAException',
                        'message': 'Invalid DwCA definition.',
                    },
                )
        thread.assert_not_called()

    def test_background_failures_include_localization_data(self):
        error = DwCAException(
            'Duplicate identifier.',
            'dwcaDuplicateCoreIdentifier',
            identifierTerm='occurrenceID',
        )
        for endpoint in ('export', 'force_update'):
            with self.subTest(endpoint=endpoint), \
                 patch('specifyweb.backend.export.views.Thread') as thread, \
                 patch('specifyweb.backend.export.views.check_permission_targets'), \
                 patch('specifyweb.backend.export.views.get_app_resource',
                       return_value=(DWCA_DEFINITION, None, None)), \
                 patch('specifyweb.backend.export.views.make_dwca', side_effect=error), \
                 patch('specifyweb.backend.export.views.update_feed', side_effect=error), \
                 patch('specifyweb.backend.export.views.Message.objects.create') as notify, \
                 self.assertLogs('specifyweb.backend.export.views', level='ERROR'):
                request = RequestFactory().post(
                    '/export/', {'definition': 'valid'}
                )
                request.user = Mock(is_authenticated=True)
                request.specify_user = Mock(id=1)
                request.specify_collection = Mock(id=1)
                self.assertEqual(getattr(export_views, endpoint)(request).status_code, 200)
                thread.call_args.kwargs['target']()
                payload = json.loads(notify.call_args.kwargs['content'])
                self.assertEqual(payload['localizationKey'], 'dwcaDuplicateCoreIdentifier')
                self.assertEqual(payload['identifierTerm'], 'occurrenceID')
                self.assertEqual(payload['exception'], 'Duplicate identifier.')

    def test_preserves_search_synonymy_in_export_queries(self):
        node = ET.fromstring(DWCA_DEFINITION).find('core/queries/query')
        self.assertFalse(Query.from_xml(node).search_synonymy)
        node.set('searchSynonymy', 'true')
        self.assertTrue(Query.from_xml(node).search_synonymy)

    def test_preserves_distinct_in_export_queries(self):
        node = ET.fromstring(DWCA_DEFINITION).find('core/queries/query')
        self.assertFalse(Query.from_xml(node).distinct)
        node.set('selectDistinct', 'true')
        self.assertTrue(Query.from_xml(node).distinct)

    def test_preserves_strict_matching_in_export_query_fields(self):
        for strict in (False, True):
            node = ET.fromstring(DWCA_DEFINITION).find('core/queries/query')
            node[0].set('isStrict', str(strict).lower())
            query = Query.from_xml(node)
            self.assertEqual(query.get_field_specs()[0].strict, strict)

    def test_rejects_empty_unsafe_and_reserved_file_names(self):
        for name in ('', ' ', '.', '..', '/tmp/output.csv', '../output.csv',
                     'folder/output.csv', 'folder\\output.csv', 'C:output.csv',
                     'meta.xml', ' EML.XML '):
            with self.subTest(name=name), self.assertRaises(DwCAException):
                validate_definition(DWCA_DEFINITION.replace('collection_objects.csv', name))

    def test_rejects_duplicate_file_names_across_all_queries(self):
        for extension, name in ((False, 'collection_objects.csv'),
                                (True, ' COLLECTION_OBJECTS.CSV ')):
            tree = ET.fromstring(DWCA_DEFINITION)
            query = ET.fromstring(ET.tostring(tree.find('core/queries/query')))
            query.set('name', name)
            if extension:
                stanza = ET.SubElement(tree, 'extension', rowType='https://example.org/extension')
                ET.SubElement(stanza, 'queries').append(query)
            else:
                tree.find('core/queries').append(query)
            with self.subTest(extension=extension), self.assertRaises(DwCAException):
                validate_definition(ET.tostring(tree))

    def test_trims_valid_file_names(self):
        core, _ = validate_definition(
            DWCA_DEFINITION.replace('collection_objects.csv', ' occurrence.csv ')
        )
        self.assertEqual(core.queries[0].file_name, 'occurrence.csv')

    @staticmethod
    def stanza(is_core, fields, index=0):
        return namedtuple('TestStanza', 'is_core export_fields id_field_idx')(
            is_core, fields, index
        )

    def test_conflicting_fields_do_not_echo_query_values(self):
        queries = [
            Mock(get_export_fields=Mock(return_value=('private first field',))),
            Mock(get_export_fields=Mock(return_value=('private second field',))),
        ]
        with self.assertRaisesMessage(
            DwCAException, 'Query definitions have conflicting fields.'
        ) as caught:
            Stanza.get_export_fields(queries)
        self.assertNotIn('private', str(caught.exception))

    def test_requires_matching_extension_identifier(self):
        core = self.stanza(
            True,
            [ExportField(0, 'http://rs.tdwg.org/dwc/terms/occurrenceID', True)],
        )
        extension = self.stanza(False, [ExportField(0, 'eventID', True)])
        with self.assertRaises(DwCAException):
            validate_stanzas(core, [extension])

    def test_allows_multiple_extensions(self):
        occurrence_id = 'http://rs.tdwg.org/dwc/terms/occurrenceID'
        core = self.stanza(True, [ExportField(0, occurrence_id, True)])
        extension = self.stanza(False, [ExportField(0, occurrence_id, True)])
        validate_stanzas(core, [extension, extension])

    def test_allows_legacy_identifiers_without_terms(self):
        core = self.stanza(True, [ExportField(0, None, True)])
        extension = self.stanza(False, [ExportField(0, None, True)])
        validate_stanzas(core, [extension])

    def test_rejects_incorrect_explicit_core_identifier_term(self):
        core = self.stanza(True, [ExportField(0, 'eventID', True)])
        with self.assertRaises(DwCAException):
            validate_stanzas(core, [])

    def test_legacy_identifiers_do_not_allow_other_unmapped_display_fields(self):
        for is_core in (True, False):
            with self.subTest(is_core=is_core):
                core = self.stanza(True, [ExportField(0, None, True)])
                unmapped = self.stanza(is_core, [
                    ExportField(0, None, True),
                    ExportField(1, None, False),
                ])
                with self.assertRaises(DwCAException):
                    validate_stanzas(
                        unmapped if is_core else core,
                        [] if is_core else [unmapped],
                    )

    def test_skips_empty_core_identifiers_and_retains_duplicate_detection(self):
        core_ids = set()
        row_type = 'http://rs.tdwg.org/dwc/terms/Occurrence'

        self.assertFalse(_collect_core_id(None, core_ids, row_type))
        self.assertFalse(_collect_core_id('', core_ids, row_type))
        self.assertTrue(_collect_core_id('valid-id', core_ids, row_type))
        self.assertEqual(core_ids, {'valid-id'})
        self.assertNotIn(None, core_ids)
        self.assertNotIn('', core_ids)
        with self.assertRaises(DwCAException) as caught:
            _collect_core_id('valid-id', core_ids, row_type)
        self.assertEqual(caught.exception.data['localizationKey'], 'dwcaDuplicateCoreIdentifier')
        self.assertEqual(caught.exception.data['identifierTerm'],
                         'http://rs.tdwg.org/dwc/terms/occurrenceID')

    def test_uses_core_row_type_base_table(self):
        collecting_event_id = datamodel.get_table_strict('collectingevent').tableId
        collection_object_id = datamodel.get_table_strict('collectionobject').tableId
        definition = f'''
            <archive>
              <core rowType="http://rs.tdwg.org/dwc/terms/Event">
                <queries>
                  <query contextTableId="{collecting_event_id}" name="event.csv">
                    <id stringId="1.collectingevent.guid" isRelFld="false"
                        oper="11" value="" isNot="false"
                        term="http://rs.tdwg.org/dwc/terms/eventID" />
                  </query>
                </queries>
              </core>
            </archive>
        '''
        validate_definition(definition)

        invalid_definition = definition.replace(
            f'contextTableId="{collecting_event_id}"',
            f'contextTableId="{collection_object_id}"',
        )
        with self.assertRaises(DwCAException):
            validate_definition(invalid_definition)

    def test_translates_missing_query_field_attributes(self):
        definition = '''
            <archive>
              <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
                <queries>
                  <query contextTableId="1" name="occurrence.csv">
                    <id isRelFld="false" oper="11" value="" isNot="false"
                        term="http://rs.tdwg.org/dwc/terms/occurrenceID" />
                  </query>
                </queries>
              </core>
            </archive>
        '''
        with self.assertRaises(DwCAException):
            validate_definition(definition)

    def test_translates_missing_constant_field_attributes(self):
        definition = '''
            <archive>
              <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
                <queries>
                  <query contextTableId="1" name="occurrence.csv">
                    <id stringId="1.collectionobject.guid" isRelFld="false"
                        oper="11" value="" isNot="false"
                        term="http://rs.tdwg.org/dwc/terms/occurrenceID" />
                  </query>
                </queries>
                <field value="PreservedSpecimen" />
              </core>
            </archive>
        '''
        with self.assertRaises(DwCAException):
            validate_definition(definition)


FEED_XML = """<feed>
  <title>Test Feed</title>
  <description>Test feed description</description>
  <language>en</language>
  <item filename="test_export.zip" days="1" collectionid="{collection_id}" userid="{user_id}" definition="DwCATestDefinition" metadata="DwCATestEML" publish="true">
    <title>Test Item</title>
    <id>test-item-id</id>
    <guid>test-item-guid</guid>
    <description>test item description</description>
  </item>
  <item filename="unpublished_export.zip" days="1" collectionid="{collection_id}" userid="{user_id}" definition="DwCATestDefinition" metadata="DwCATestEML" publish="false">
    <title>Unpublished Item</title>
    <id>unpublished-item-id</id>
    <guid>unpublished-item-guid</guid>
    <description>unpublished item description</description>
  </item>
  <item filename="missing_archive_export.zip" days="1" collectionid="{collection_id}" userid="{user_id}" definition="DwCATestDefinition" metadata="DwCATestEML" publish="true">
    <title>Missing Archive Item</title>
    <id>missing-archive-item-id</id>
    <guid>missing-archive-item-guid</guid>
    <description>missing archive item description</description>
  </item>
</feed>"""

DWCA_DEFINITION = """<definition>
  <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
    <queries>
      <query contextTableId="1" name="collection_objects.csv">
        <id stringId="1.collectionobject.collectionobjectid" isRelFld="false" oper="1" value="" isNot="false" term="http://rs.tdwg.org/dwc/terms/occurrenceID"/>
        <field stringId="1.collectionobject.catalognumber" isRelFld="false" oper="1" value="" isNot="false" term="dwc:catalogNumber"/>
      </query>
    </queries>
  </core>
</definition>"""

EML = "<eml><dataset/></eml>"


def noop(*args, **kwargs):
    pass


class ExportFeedTests(SQLAlchemySetup):
    def setUp(self):
        super().setUp()
        directory = Spappresourcedir.objects.create(ispersonal=False)

        def create_resource(name, data):
            resource = Spappresource.objects.create(
                spappresourcedir=directory,
                specifyuser=self.specifyuser,
                level=0,
                name=name,
                mimetype='text/xml',
            )
            Spappresourcedata.objects.create(
                spappresource=resource,
                data=data.encode(),
            )

        create_resource('DwCATestDefinition', DWCA_DEFINITION)
        create_resource('DwCATestEML', EML)
        create_resource(
            'ExportFeed',
            FEED_XML.format(
                collection_id=self.collection.id,
                user_id=self.specifyuser.id,
            ),
        )

    def test_update_feed_generates_archive_and_notification(self):
        definition = Spappresourcedata.objects.get(
            spappresource__name='DwCATestDefinition'
        )
        definition.data = DWCA_DEFINITION.replace(
            'name="collection_objects.csv"',
            'name="collection_objects.csv" selectDistinct="true"',
        ).encode()
        definition.save(update_fields=['data'])
        with tempfile.TemporaryDirectory() as tmp:
            with patch('specifyweb.backend.export.feed.FEED_DIR', tmp):
                # make_dwca must run queries against the Django test database
                with patch('specifyweb.backend.export.dwca.session_context', ExportFeedTests.test_session_context):
                    with patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len', noop):
                        with patch('specifyweb.backend.export.dwca.query_to_csv', wraps=query_to_csv) as export_query:
                            update_feed(force=True)
            self.assertTrue(export_query.call_args_list)
            self.assertTrue(all(call.kwargs['distinct'] for call in export_query.call_args_list))

            path = os.path.join(tmp, 'test_export.zip')
            self.assertTrue(os.path.exists(path))

            with ZipFile(path) as archive:
                names = archive.namelist()

            self.assertIn('meta.xml', names)
            self.assertIn('eml.xml', names)
            self.assertIn('collection_objects.csv', names)

            # the user gets a notification that the feed item was updated
            self.assertTrue(
                Message.objects.filter(
                    user=self.specifyuser,
                    content__contains='test_export.zip',
                ).exists()
            )

    def test_update_feed_skips_non_admin_owned_items_and_continues(self):
        non_admin = type(self.specifyuser).objects.create(
            name='non-admin-feed-owner', password='unused',
        )
        shadow_names = ('ResourceOwnerDefinition', 'DirectoryOwnerDefinition')
        for index, name in enumerate(shadow_names):
            directory = Spappresourcedir.objects.create(
                collection=self.collection,
                discipline=self.discipline,
                ispersonal=False,
                specifyuser=non_admin if index else self.specifyuser,
            )
            resource = Spappresource.objects.create(
                spappresourcedir=directory,
                specifyuser=non_admin if not index else self.specifyuser,
                level=0,
                name=name,
                mimetype='text/xml',
            )
            Spappresourcedata.objects.create(
                spappresource=resource, data=DWCA_DEFINITION.encode(),
            )

        feed_xml = FEED_XML.format(
            collection_id=self.collection.id,
            user_id=self.specifyuser.id,
        ).replace(
            'definition="DwCATestDefinition"',
            f'definition="{shadow_names[0]}"',
            1,
        ).replace(
            'definition="DwCATestDefinition"',
            f'definition="{shadow_names[1]}"',
            1,
        )
        generated = []

        def fake_make_dwca(collection, user, definition, path, eml=None):
            generated.append(definition)
            with open(path, 'wb') as archive:
                archive.write(b'archive')

        with tempfile.TemporaryDirectory() as tmp:
            with (
                patch('specifyweb.backend.export.feed.FEED_DIR', tmp),
                patch('specifyweb.backend.export.feed.get_feed_resource', return_value=feed_xml),
                patch('specifyweb.backend.export.feed.make_dwca', side_effect=fake_make_dwca),
                patch('specifyweb.backend.export.feed.create_notification'),
            ):
                with self.assertLogs('specifyweb.backend.export.feed', level='WARNING') as logs:
                    update_feed(force=True)

            self.assertEqual(len(generated), 1)
            self.assertEqual(bytes(generated[0]).decode(), DWCA_DEFINITION)
            self.assertFalse(os.path.exists(os.path.join(tmp, 'test_export.zip')))
            self.assertFalse(os.path.exists(os.path.join(tmp, 'unpublished_export.zip')))
            self.assertTrue(os.path.exists(os.path.join(tmp, 'missing_archive_export.zip')))
            self.assertEqual(len(logs.records), 2)

    def test_legacy_definition_does_not_block_later_feed_items(self):
        definition_resource = Spappresource.objects.get(name='DwCATestDefinition')
        legacy_resource = Spappresource.objects.create(
            spappresourcedir=definition_resource.spappresourcedir,
            specifyuser=self.specifyuser,
            level=0,
            name='LegacyDwCATestDefinition',
            mimetype='text/xml',
        )
        Spappresourcedata.objects.create(
            spappresource=legacy_resource,
            data=DWCA_DEFINITION.replace(
                ' term="http://rs.tdwg.org/dwc/terms/occurrenceID"', ''
            ).encode(),
        )
        feed_xml = FEED_XML.format(
            collection_id=self.collection.id,
            user_id=self.specifyuser.id,
        ).replace(
            'definition="DwCATestDefinition"',
            'definition="LegacyDwCATestDefinition"',
            1,
        )

        with tempfile.TemporaryDirectory() as tmp:
            with (
                patch('specifyweb.backend.export.feed.FEED_DIR', tmp),
                patch('specifyweb.backend.export.feed.get_feed_resource', return_value=feed_xml),
                patch('specifyweb.backend.export.dwca.session_context', ExportFeedTests.test_session_context),
                patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len', noop),
            ):
                update_feed(force=True)

            for filename in (
                'test_export.zip',
                'unpublished_export.zip',
                'missing_archive_export.zip',
            ):
                with self.subTest(filename=filename):
                    with ZipFile(os.path.join(tmp, filename)) as archive:
                        self.assertIn('meta.xml', archive.namelist())
                        self.assertIn('collection_objects.csv', archive.namelist())
                    self.assertTrue(Message.objects.filter(
                        user=self.specifyuser,
                        content__contains=filename,
                    ).exists())

    def test_rss_feed_lists_published_items(self):
        with tempfile.TemporaryDirectory() as tmp:
            # create the archive file that the feed references
            open(os.path.join(tmp, 'test_export.zip'), 'w').close()

            with patch('specifyweb.backend.export.views.FEED_DIR', tmp):
                response = Client().get('/export/rss/')

            self.assertEqual(response.status_code, 200)
            content = response.content.decode()
            self.assertIn('test_export.zip', content)
            self.assertIn('Test Item', content)

            # unpublished items and items with no archive file are excluded
            self.assertNotIn('unpublished_export.zip', content)
            self.assertNotIn('Unpublished Item', content)
            self.assertNotIn('missing_archive_export.zip', content)
        self.assertNotIn('Missing Archive Item', content)
