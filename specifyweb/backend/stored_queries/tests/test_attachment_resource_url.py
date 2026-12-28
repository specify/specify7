import csv
import io
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch
from zipfile import ZipFile

from django.core.exceptions import BadRequest
from django.test import SimpleTestCase, override_settings
from sqlalchemy import String, create_engine, sql

from specifyweb.backend.attachment_gw import views as attachment_gw
from specifyweb.backend.export.dwca import make_dwca, validate_definition
from specifyweb.backend.stored_queries.execution import (
    check_query_permissions, execute, query_to_csv,
)
from specifyweb.backend.stored_queries.attachment_urls import AttachmentURLType, asset_url_config
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec
from specifyweb.backend.stored_queries.queryfield import EphemeralField, QueryField
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.backend.stored_queries.tests.utils import make_query_fields_test
from specifyweb.specify.models import (
    Attachment, Collectionobjectattachment, Preparation, Preparationattachment, Preptype,
)


@override_settings(WEB_ATTACHMENT_COLLECTION="Test Collection & Images",
                   WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET=False)
class TestAttachmentResourceURLProjection(SimpleTestCase):
    def test_dwca_core_aggregation_preserves_other_field_semantics(self):
        definition = '''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.{field}"
                  isRelFld="{relation}" oper="{operator}" value="" isNot="{negate}"
                  formatName="existing" term="http://purl.org/dc/terms/references"/>
            </query></queries>
          </core>
        </definition>'''
        for field, relation, operator, negate in (
            ('resourceURL', 'false', 1, 'false'),
            ('resourceURL', 'false', 8, 'true'),
            ('attachmentLocation', 'false', 8, 'false'),
            ('attachment', 'true', 8, 'false'),
        ):
            with self.subTest(field=field, operator=operator, negate=negate):
                core, _ = validate_definition(definition.format(
                    field=field, relation=relation, operator=operator, negate=negate,
                ))
                query = core.queries[0]
                self.assertEqual(
                    query.get_field_specs(aggregate_media=True)[1],
                    query.get_field_specs()[1],
                )

    def project(self, resource_url, location, path=None):
        spec = QueryFieldSpec.from_path(path or ["Attachment", "resourceURL"])
        attachment = sql.select([
            sql.literal(resource_url, type_=String).label("resourceURL"),
            sql.literal(location, type_=String).label("attachmentLocation"),
        ]).alias("attachment")
        orm_model = SimpleNamespace(**attachment.c)
        query = Mock()
        query.collection = SimpleNamespace(collectionname="Separate Collection")
        query.build_join.return_value = (
            query, orm_model, spec.table, spec.get_field()
        )
        returned_query, projection, field, table = spec.add_spec_to_query(
            query, attachment_url_tagged=spec.table.name == 'Attachment'
        )
        self.assertIs(returned_query, query)
        self.assertIs(field, spec.get_field())
        self.assertIs(table, spec.table)

        engine = create_engine("sqlite://")
        try:
            with engine.connect() as connection:
                value = connection.execute(sql.select([projection])).scalar()
                if spec.get_field().name == 'resourceURL':
                    return AttachmentURLType(asset_url_config(query.collection)[0]).process_result_value(
                        value, None
                    )
                return value
        finally:
            engine.dispose()

    def test_projection(self):
        with patch.object(
            attachment_gw, "server_urls", {"read": "https://assets.example/fileget"}
        ):
            for resource_url, location, expected in [
                ("https://external.example/image.jpg", "image.jpg",
                 "https://external.example/image.jpg"),
                ("https://external.example/image.jpg", None,
                 "https://external.example/image.jpg"),
                ("", "image.jpg",
                 "https://assets.example/fileget"
                 "?coll=Test+Collection+%26+Images&type=O&filename=image.jpg"),
                (" \t\n", "image.jpg",
                 "https://assets.example/fileget"
                 "?coll=Test+Collection+%26+Images&type=O&filename=image.jpg"),
                (None, "image.jpg",
                 "https://assets.example/fileget"
                 "?coll=Test+Collection+%26+Images&type=O&filename=image.jpg"),
                (None, None, None),
                (None, " \t ", None),
            ]:
                with self.subTest(resource_url=resource_url, location=location):
                    self.assertEqual(self.project(resource_url, location), expected)

    def test_unconfigured_asset_server(self):
        with patch.object(attachment_gw, "server_urls", None):
            self.assertEqual(
                self.project("https://external.example/image.jpg", None),
                "https://external.example/image.jpg",
            )
            self.assertIsNone(self.project(None, "image.jpg"))

    @override_settings(WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET=True)
    def test_protected_asset_server_does_not_produce_an_expiring_url(self):
        with patch.object(attachment_gw, "server_urls", {
            "read": "https://assets.example/fileget"
        }), self.assertLogs(
            'specifyweb.backend.stored_queries.queryfieldspec', level='WARNING'
        ):
            self.assertIsNone(self.project(None, "image.jpg"))
            self.assertEqual(
                self.project("https://external.example/image.jpg", "image.jpg"),
                "https://external.example/image.jpg",
            )

    def test_joined_attachment(self):
        with patch.object(
            attachment_gw, "server_urls", {"read": "https://assets.example/fileget"}
        ):
            self.assertEqual(
                self.project(None, "joined.jpg", [
                    "CollectionObject", "collectionObjectAttachments",
                    "attachment", "resourceURL"
                ]),
                "https://assets.example/fileget"
                "?coll=Test+Collection+%26+Images&type=O&filename=joined.jpg",
            )

    def test_read_endpoint_with_query_parameters(self):
        with patch.object(attachment_gw, "server_urls", {
            "read": "https://assets.example/fileget?existing=value"
        }):
            self.assertEqual(
                self.project(None, "image.jpg"),
                "https://assets.example/fileget?existing=value"
                "&coll=Test+Collection+%26+Images&type=O&filename=image.jpg",
            )

    def test_other_attachment_fields_are_unchanged(self):
        with patch.object(
            attachment_gw, "server_urls", {"read": "https://assets.example/fileget"}
        ):
            self.assertEqual(
                self.project(None, "image.jpg", ["Attachment", "attachmentLocation"]),
                "image.jpg",
            )

    @override_settings(
        WEB_ATTACHMENT_COLLECTION=None, SEPARATE_WEB_ATTACHMENT_FOLDERS=True
    )
    def test_separate_collection_folder(self):
        with patch.object(
            attachment_gw, "server_urls", {"read": "https://assets.example/fileget"}
        ):
            self.assertEqual(
                self.project(None, "image.jpg"),
                "https://assets.example/fileget"
                "?coll=Separate+Collection&type=O&filename=image.jpg",
            )


@override_settings(WEB_ATTACHMENT_COLLECTION="Test Collection",
                   WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET=False)
class TestAttachmentResourceURLResults(SQLAlchemySetup):
    def setUp(self):
        super().setUp()
        server_urls = patch.object(
            attachment_gw, "server_urls", {"read": "https://assets.example/fileget"}
        )
        server_urls.start()
        self.addCleanup(server_urls.stop)
        self.attachments = [
            Attachment.objects.create(
                resourceurl=None if url and location else url,
                attachmentlocation=location,
            )
            for url, location in [
                ("https://external.example/image.jpg", "external.jpg"),
                (None, "image.jpg"),
                ("", "blank.jpg"),
                (None, "photo & é #1.jpg"),
                (None, None),
            ]
        ]
        # Preserve a legacy conflicting record to test projection precedence.
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl="https://external.example/image.jpg"
        )
        self.expected = [
            (self.attachments[0].id, "https://external.example/image.jpg"),
            (self.attachments[1].id,
             "https://assets.example/fileget"
             "?coll=Test+Collection&type=O&filename=image.jpg"),
            (self.attachments[2].id,
             "https://assets.example/fileget"
             "?coll=Test+Collection&type=O&filename=blank.jpg"),
            (self.attachments[3].id,
             "https://assets.example/fileget"
             "?coll=Test+Collection&type=O&filename=photo+%26+%C3%A9+%231.jpg"),
            (self.attachments[4].id, None),
        ]
        self.table, self.fields = make_query_fields_test(
            "Attachment", [["resourceURL"]]
        )

    def test_query_results(self):
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=self.fields, limit=0, offset=0,
            )
        self.assertCountEqual(result["results"], self.expected)

    def test_count_only_reports_attachment_url_warning(self):
        with patch.object(attachment_gw, 'server_urls', None), \
             TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=True, query_fields=self.fields, limit=0, offset=0,
            )
        self.assertEqual(result['attachmentUrlWarning'], 'unavailable')

    def test_empty_filter_uses_stored_url_but_displays_managed_url(self):
        fields = [self.fields[0]._replace(op_num=12)]
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertIn(self.expected[1], result['results'])
        self.assertNotIn(self.expected[0], result['results'])

    def test_sort_uses_stored_resource_url(self):
        fields = [self.fields[0]._replace(sort_type=1)]
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertLess(
            result['results'].index(self.expected[1]),
            result['results'].index(self.expected[0]),
        )

    def test_batch_edit_projection_keeps_stored_url(self):
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=self.fields, limit=0, offset=0,
                resolve_attachment_urls=False,
            )
        self.assertIn((self.attachments[1].id, None), result['results'])

    def test_distinct_query_decodes_managed_urls(self):
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=True, series=False,
                count_only=False, query_fields=self.fields, limit=0, offset=0,
            )
        self.assertIn(self.expected[3][1], [row[1] for row in result['results']])

    def test_csv_export(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "attachments.csv"
            with patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                with TestAttachmentResourceURLResults.test_session_context() as session:
                    query_to_csv(
                        session, self.collection, self.specifyuser,
                        self.table.tableId, self.fields, path,
                    )
            with path.open(newline="") as exported:
                rows = list(csv.reader(exported))
        self.assertCountEqual(
            rows,
            [[str(record_id), url if url is not None else ""]
             for record_id, url in self.expected],
        )

    def test_location_is_raw_in_queries_but_resolved_in_exports(self):
        _, fields = make_query_fields_test("Attachment", [["attachmentLocation"]])
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, self.table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertIn((self.attachments[1].id, "image.jpg"), result["results"])
        with TemporaryDirectory() as directory:
            path = Path(directory) / "attachments.csv"
            with patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                with TestAttachmentResourceURLResults.test_session_context() as session:
                    query_to_csv(
                        session, self.collection, self.specifyuser,
                        self.table.tableId, fields, path,
                    )
            with path.open(newline="") as exported:
                rows = list(csv.reader(exported))
        self.assertCountEqual(
            rows,
            [[str(record_id), url if url is not None else ""]
             for record_id, url in self.expected],
        )

    def test_unavailable_asset_server_warns_and_preserves_external_urls(self):
        with patch.object(attachment_gw, "server_urls", None), self.assertLogs(
            'specifyweb.backend.stored_queries.queryfieldspec', level='WARNING'
        ):
            with TestAttachmentResourceURLResults.test_session_context() as session:
                result = execute(
                    session, self.collection, self.specifyuser, self.table.tableId,
                    search_synonymy=False, distinct=False, series=False,
                    count_only=False, query_fields=self.fields, limit=0, offset=0,
                )
            self.assertEqual(result['attachmentUrlWarning'], 'unavailable')
            self.assertIn(
                (self.attachments[0].id, 'https://external.example/image.jpg'),
                result['results'],
            )
            self.assertIn((self.attachments[1].id, None), result['results'])

            warnings = set()
            with TemporaryDirectory() as directory:
                path = Path(directory) / 'attachments.csv'
                with patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                    with TestAttachmentResourceURLResults.test_session_context() as session:
                        query_to_csv(
                            session, self.collection, self.specifyuser,
                            self.table.tableId, self.fields, path,
                            attachment_url_warnings=warnings,
                        )
                with path.open(newline='') as exported:
                    rows = list(csv.reader(exported))
            self.assertEqual(warnings, {'unavailable'})
            self.assertIn([str(self.attachments[1].id), ''], rows)
            self.assertIn(
                [str(self.attachments[0].id), 'https://external.example/image.jpg'],
                rows,
            )

    @override_settings(WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET=True)
    def test_protected_asset_server_warns_in_export(self):
        warnings = set()
        with self.assertLogs(
            'specifyweb.backend.stored_queries.queryfieldspec', level='WARNING'
        ), TemporaryDirectory() as directory:
            path = Path(directory) / 'attachments.csv'
            with patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                with TestAttachmentResourceURLResults.test_session_context() as session:
                    query_to_csv(
                        session, self.collection, self.specifyuser,
                        self.table.tableId, self.fields, path,
                        attachment_url_warnings=warnings,
                    )
            with path.open(newline='') as exported:
                rows = list(csv.reader(exported))
        self.assertEqual(warnings, {'protected'})
        self.assertIn([str(self.attachments[1].id), ''], rows)
        self.assertIn(
            [str(self.attachments[0].id), 'https://external.example/image.jpg'],
            rows,
        )

    @patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len')
    def test_attachment_url_aggregation_in_query_and_csv(self, _set_group_concat_max_len):
        co = self.collectionobjects[0]
        for ordinal, attachment in enumerate(
            [self.attachments[0], self.attachments[3], self.attachments[4]]
        ):
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl='https://external.example/image.jpg'
        )
        table, fields = make_query_fields_test(
            'CollectionObject', [['collectionObjectAttachments']]
        )
        fields = [fields[0]._replace(format_name='Attachment URLs')]
        expected = f'{self.expected[0][1]}; {self.expected[3][1]}'
        with TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertIn((co.id, expected), result['results'])

        with TemporaryDirectory() as directory:
            path = Path(directory) / 'attachments.csv'
            with TestAttachmentResourceURLResults.test_session_context() as session:
                query_to_csv(
                    session, self.collection, self.specifyuser, table.tableId,
                    fields, path,
                )
            with path.open(newline='') as exported:
                self.assertIn([str(co.id), expected], list(csv.reader(exported)))

    @patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len')
    def test_attachment_url_aggregate_rejects_plaintext_filters(self, _max_len):
        co = self.collectionobjects[0]
        Collectionobjectattachment.objects.create(
            collectionobject=co, attachment=self.attachments[0], ordinal=0,
            collectionmemberid=self.collection.id,
        )
        table, fields = make_query_fields_test(
            'CollectionObject', [['collectionObjectAttachments']]
        )
        field = fields[0]._replace(format_name='Attachment URLs')
        for operator, negate in (
            (1, False), (1, True), (11, False), (11, True), (8, True),
        ):
            with self.subTest(operator=operator, negate=negate):
                filtered = field._replace(
                    op_num=operator, value='https://external.example/image.jpg',
                    negate=negate,
                )
                with self.assertRaisesMessage(BadRequest, 'Filtering attachment URL aggregates'):
                    with TestAttachmentResourceURLResults.test_session_context() as session:
                        execute(
                            session, self.collection, self.specifyuser, table.tableId,
                            search_synonymy=False, distinct=False, series=False,
                            count_only=False, query_fields=[filtered], limit=0, offset=0,
                        )

        serialized = EphemeralField(
            stringId=field.fieldspec.to_stringid(), isRelFld=True, operStart=11,
            startValue='https://external.example/image.jpg', isNot=False,
            isDisplay=True, formatName='Attachment URLs', sortType=0, isStrict=False,
        )
        with self.assertRaisesMessage(BadRequest, 'Filtering attachment URL aggregates'):
            QueryField.from_spqueryfield(serialized)
        with self.assertRaisesMessage(BadRequest, 'Filtering attachment URL aggregates'):
            QueryField.from_spqueryfield(
                serialized._replace(startValue=''), value='https://external.example/image.jpg'
            )
        self.assertEqual(
            QueryField.from_spqueryfield(serialized, value='').value, ''
        )

        with TemporaryDirectory() as directory:
            with self.assertRaisesMessage(BadRequest, 'Filtering attachment URL aggregates'):
                with TestAttachmentResourceURLResults.test_session_context() as session:
                    query_to_csv(
                        session, self.collection, self.specifyuser, table.tableId,
                        [field._replace(
                            format_name=None, op_num=11,
                            value='https://external.example/image.jpg',
                        )],
                        Path(directory) / 'attachments.csv',
                    )

    @patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len')
    def test_attachment_url_aggregate_supports_empty_checks(self, _max_len):
        co = self.collectionobjects[0]
        other = self.collectionobjects[1]
        Collectionobjectattachment.objects.create(
            collectionobject=co, attachment=self.attachments[0], ordinal=0,
            collectionmemberid=self.collection.id,
        )
        table, fields = make_query_fields_test(
            'CollectionObject', [['collectionObjectAttachments']]
        )
        for negate, expected_id, excluded_id in (
            (False, other.id, co.id),
            (True, co.id, other.id),
        ):
            field = fields[0]._replace(
                format_name='Attachment URLs', op_num=12, value='', negate=negate
            )
            serialized = EphemeralField(
                stringId=field.fieldspec.to_stringid(), isRelFld=True, operStart=12,
                startValue='', isNot=negate, isDisplay=True, formatName='Attachment URLs',
                sortType=0, isStrict=False,
            )
            for candidate in (field, QueryField.from_spqueryfield(serialized)):
                with self.subTest(negate=negate, field=candidate):
                    with TestAttachmentResourceURLResults.test_session_context() as session:
                        result = execute(
                            session, self.collection, self.specifyuser, table.tableId,
                            search_synonymy=False, distinct=False, series=False,
                            count_only=False, query_fields=[candidate], limit=0, offset=0,
                        )
                    ids = {row[0] for row in result['results']}
                    self.assertIn(expected_id, ids)
                    self.assertNotIn(excluded_id, ids)

    @patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len')
    def test_attachment_aggregation_preserves_query_formatter_and_resolves_export(
        self, _set_group_concat_max_len
    ):
        co = self.collectionobjects[0]
        for ordinal, attachment in enumerate(self.attachments[:2]):
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
            Attachment.objects.filter(id=attachment.id).update(title=f'Title {1 - ordinal}')
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl='https://external.example/image.jpg'
        )
        formatters = '''<formatters>
          <format name="Link" class="edu.ku.brc.specify.datamodel.CollectionObjectAttachment" default="true">
            <switch single="true"><fields><field>attachment.title</field></fields></switch>
          </format>
          <aggregators>
            <aggregator name="Links" class="edu.ku.brc.specify.datamodel.CollectionObjectAttachment"
              default="true" format="Link" separator="; " orderfieldname="ordinal"/>
            <aggregator name="Selected" class="edu.ku.brc.specify.datamodel.CollectionObjectAttachment"
              format="Link" separator=" | " orderfieldname="attachment.title"/>
          </aggregators>
        </formatters>'''
        table, fields = make_query_fields_test(
            'CollectionObject', [['collectionObjectAttachments']]
        )
        fields = [fields[0]._replace(format_name='Selected')]
        with patch(
            'specifyweb.backend.stored_queries.format.app_resource.get_app_resource',
            return_value=(formatters, None, None),
        ):
            with TestAttachmentResourceURLResults.test_session_context() as session:
                result = execute(
                    session, self.collection, self.specifyuser, table.tableId,
                    search_synonymy=False, distinct=False, series=False,
                    count_only=False, query_fields=fields, limit=0, offset=0,
                )
            self.assertIn((co.id, 'Title 0 | Title 1'), result['results'])
            with TemporaryDirectory() as directory:
                path = Path(directory) / 'attachments.csv'
                with TestAttachmentResourceURLResults.test_session_context() as session:
                    query_to_csv(
                        session, self.collection, self.specifyuser, table.tableId,
                        fields, path,
                    )
                with path.open(newline='') as exported:
                    self.assertIn(
                        [str(co.id), f'{self.expected[1][1]} | {self.expected[0][1]}'],
                        list(csv.reader(exported)),
                    )

    @patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len')
    def test_url_aggregation_uses_ordinal_when_aggregator_has_no_order(self, _max_len):
        co = self.collectionobjects[0]
        for ordinal, attachment in ((1, self.attachments[0]), (0, self.attachments[1])):
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl='https://external.example/image.jpg'
        )
        formatters = '''<formatters><aggregators>
          <aggregator name="Links" class="edu.ku.brc.specify.datamodel.CollectionObjectAttachment"
            default="true" separator=" | "/>
          <aggregator name="Attachment URLs" class="edu.ku.brc.specify.datamodel.CollectionObjectAttachment"
            separator=" / " orderfieldname="attachment.title"/>
        </aggregators></formatters>'''
        table, fields = make_query_fields_test('CollectionObject', [['collectionObjectAttachments']])
        fields = [fields[0]._replace(format_name='Attachment URLs')]
        with patch(
            'specifyweb.backend.stored_queries.format.app_resource.get_app_resource',
            return_value=(formatters, None, None),
        ), TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertIn(
            (co.id, f'{self.expected[1][1]} | {self.expected[0][1]}'), result['results']
        )

        Attachment.objects.filter(id=self.attachments[0].id).update(title='A')
        Attachment.objects.filter(id=self.attachments[1].id).update(title='Z')
        formatters = formatters.replace('separator=" | "', 'separator=" | " orderfieldname="attachment.title"')
        with patch(
            'specifyweb.backend.stored_queries.format.app_resource.get_app_resource',
            return_value=(formatters, None, None),
        ), TestAttachmentResourceURLResults.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, table.tableId,
                search_synonymy=False, distinct=False, series=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertIn(
            (co.id, f'{self.expected[0][1]} | {self.expected[1][1]}'), result['results']
        )

    def test_attachment_aggregation_requires_attachment_read_permission(self):
        table, fields = make_query_fields_test(
            'CollectionObject', [['collectionObjectAttachments']]
        )

        def check_permission(_collection, _user, model, _action):
            if model.name == 'Attachment':
                raise PermissionError('Attachment read denied')

        with patch(
            'specifyweb.backend.stored_queries.execution.check_table_permissions',
            side_effect=check_permission,
        ), self.assertRaisesMessage(PermissionError, 'Attachment read denied'):
            with TestAttachmentResourceURLResults.test_session_context() as session:
                execute(
                    session, self.collection, self.specifyuser, table.tableId,
                    search_synonymy=False, distinct=False, series=False,
                    count_only=False,
                    query_fields=[fields[0]._replace(format_name='Attachment URLs')],
                    limit=0, offset=0,
                )

        with patch(
            'specifyweb.backend.stored_queries.execution.check_table_permissions',
            side_effect=check_permission,
        ), patch(
            'specifyweb.backend.stored_queries.execution.set_group_concat_max_len'
        ), TemporaryDirectory() as directory, \
             self.assertRaisesMessage(PermissionError, 'Attachment read denied'):
            with TestAttachmentResourceURLResults.test_session_context() as session:
                query_to_csv(
                    session, self.collection, self.specifyuser, table.tableId,
                    fields, Path(directory) / 'attachments.csv',
                )

    @patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len')
    def test_aggregated_urls_warn_and_keep_external_when_managed_unavailable(
        self, _set_group_concat_max_len
    ):
        co = self.collectionobjects[0]
        external = 'https://external.example/image.jpg?items=a,b'
        for ordinal, attachment in enumerate(self.attachments[:2]):
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
        Attachment.objects.filter(id=self.attachments[0].id).update(resourceurl=external)
        table, fields = make_query_fields_test(
            'CollectionObject', [['collectionObjectAttachments']]
        )
        fields = [fields[0]._replace(format_name='Attachment URLs')]
        for server, requires_key, warning in [
            (None, False, 'unavailable'),
            ({'read': 'https://assets.example/fileget'}, True, 'protected'),
        ]:
            with self.subTest(warning=warning), \
                 patch.object(attachment_gw, 'server_urls', server), \
                 override_settings(WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET=requires_key):
                with TestAttachmentResourceURLResults.test_session_context() as session:
                    result = execute(
                        session, self.collection, self.specifyuser, table.tableId,
                        search_synonymy=False, distinct=False, series=False,
                        count_only=False, query_fields=fields, limit=0, offset=0,
                    )
                self.assertIn((co.id, external), result['results'])
                self.assertEqual(result['attachmentUrlWarning'], warning)
                warnings = set()
                with TemporaryDirectory() as directory:
                    path = Path(directory) / 'attachments.csv'
                    with TestAttachmentResourceURLResults.test_session_context() as session:
                        query_to_csv(
                            session, self.collection, self.specifyuser, table.tableId,
                            fields, path, attachment_url_warnings=warnings,
                        )
                    with path.open(newline='') as exported:
                        self.assertIn([str(co.id), external], list(csv.reader(exported)))
                self.assertEqual(warnings, {warning})

    def test_dwca_associated_media_resolves_attachment_fields_and_relationship(self):
        co = self.collectionobjects[0]
        Collectionobjectattachment.objects.create(
            collectionobject=co, attachment=self.attachments[3], ordinal=0,
            collectionmemberid=self.collection.id,
        )
        Collectionobjectattachment.objects.create(
            collectionobject=co, attachment=self.attachments[0], ordinal=1,
            collectionmemberid=self.collection.id,
        )
        other = self.collectionobjects[1]
        Collectionobjectattachment.objects.create(
            collectionobject=other, attachment=self.attachments[0], ordinal=0,
            collectionmemberid=self.collection.id,
        )
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl='https://external.example/image.jpg'
        )
        definition = '''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="1" value="" isNot="false"
                  term="http://rs.tdwg.org/dwc/terms/occurrenceID"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.{field}"
                  isRelFld="{relation}" oper="8" value="" isNot="false"
                  term="http://rs.tdwg.org/dwc/terms/associatedMedia"/>
            </query></queries>
          </core>
        </definition>'''
        for field, relation in (
            ('resourceURL', 'false'),
            ('attachmentLocation', 'false'),
            ('attachment', 'true'),
        ):
            with self.subTest(field=field), TemporaryDirectory() as directory:
                path = Path(directory) / 'export.zip'
                with patch('specifyweb.backend.export.dwca.session_context',
                           TestAttachmentResourceURLResults.test_session_context), \
                     patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                    make_dwca(
                        self.collection, self.specifyuser,
                        definition.format(field=field, relation=relation), str(path),
                    )
                with ZipFile(path) as archive:
                    with archive.open('occurrence.csv') as exported:
                        rows = list(csv.reader(io.TextIOWrapper(exported)))
                    meta = archive.read('meta.xml').decode()
                self.assertIn('http://rs.tdwg.org/dwc/terms/associatedMedia', meta)
                self.assertIn(
                    [str(co.id), f'{self.expected[3][1]}; {self.expected[0][1]}'],
                    rows,
                )
                self.assertIn([str(other.id), self.expected[0][1]], rows)

    def test_dwca_core_aggregates_multiple_external_resource_urls(self):
        co = self.collectionobjects[0]
        urls = [
            'https://external.example/first.jpg',
            'https://external.example/second.jpg?items=a,b',
        ]
        for ordinal, url in enumerate(urls):
            attachment = Attachment.objects.create(
                origfilename=f'image-{ordinal}.jpg', resourceurl=url
            )
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
        definition = '''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.resourceURL"
                  isRelFld="false" oper="8" value="" isNot="false"
                  term="{term}"/>
            </query></queries>
          </core>
        </definition>'''
        for term in (
            'http://rs.tdwg.org/dwc/terms/associatedMedia',
            'http://purl.org/dc/terms/references',
        ):
            with self.subTest(term=term), TemporaryDirectory() as directory:
                path = Path(directory) / 'export.zip'
                with patch('specifyweb.backend.export.dwca.session_context',
                           TestAttachmentResourceURLResults.test_session_context), \
                     patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                    make_dwca(
                        self.collection, self.specifyuser,
                        definition.format(term=term), str(path),
                    )
                with ZipFile(path) as archive, archive.open('occurrence.csv') as exported:
                    rows = list(csv.reader(io.TextIOWrapper(exported)))
                self.assertEqual(
                    [row for row in rows if row[0] == str(co.id)],
                    [[str(co.id), '; '.join(urls)]],
                )

    def test_dwca_core_aggregates_urls_across_preparations(self):
        co, other = self.collectionobjects[:2]
        preptype = Preptype.objects.create(name='Nested media', collection=self.collection)
        urls = [
            'https://external.example/first.jpg',
            'https://external.example/second.jpg?items=a,b',
            'https://external.example/other.jpg',
        ]
        for index, (collectionobject, url) in enumerate(
            ((co, urls[0]), (co, urls[1]), (other, urls[2]))
        ):
            preparation = Preparation.objects.create(
                collectionmemberid=self.collection.id, collectionobject=collectionobject,
                preptype=preptype,
            )
            attachment = Attachment.objects.create(
                origfilename=f'nested-{index}.jpg', resourceurl=url,
            )
            Preparationattachment.objects.create(
                collectionmemberid=self.collection.id, preparation=preparation,
                attachment=attachment, ordinal=0,
            )

        spec = QueryFieldSpec.from_path([
            'CollectionObject', 'preparations', 'preparationAttachments',
            'attachment', 'resourceURL',
        ])
        definition = f'''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv" selectDistinct="false">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
              <field stringId="{spec.to_stringid()}" isRelFld="false" oper="8"
                  value="" isNot="false" term="{{term}}"/>
            </query></queries>
          </core>
        </definition>'''
        for term in (
            'http://rs.tdwg.org/dwc/terms/associatedMedia',
            'http://purl.org/dc/terms/references',
        ):
            with self.subTest(term=term), TemporaryDirectory() as directory:
                path = Path(directory) / 'export.zip'
                with patch('specifyweb.backend.export.dwca.session_context',
                           TestAttachmentResourceURLResults.test_session_context), \
                     patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
                    make_dwca(
                        self.collection, self.specifyuser, definition.format(term=term), str(path)
                    )
                with ZipFile(path) as archive, archive.open('occurrence.csv') as exported:
                    rows = list(csv.reader(io.TextIOWrapper(exported)))
                self.assertEqual(len({row[0] for row in rows}), len(rows))
                co_rows = [row for row in rows if row[0] == str(co.id)]
                self.assertEqual(len(co_rows), 1)
                self.assertCountEqual(co_rows[0][1].split('; '), urls[:2])
                self.assertIn([str(other.id), urls[2]], rows)
                self.assertIn([str(self.collectionobjects[2].id), ''], rows)

        core, _ = validate_definition(definition.format(
            term='http://rs.tdwg.org/dwc/terms/associatedMedia'
        ))
        fields = core.queries[0].get_field_specs(aggregate_media=True)
        for denied_table in ('Preparation', 'PreparationAttachment', 'Attachment'):
            def check_permission(_collection, _user, table, _action):
                if table.name == denied_table:
                    raise PermissionError(f'{denied_table} read denied')

            with self.subTest(denied_table=denied_table), patch(
                'specifyweb.backend.stored_queries.execution.check_table_permissions',
                side_effect=check_permission,
            ), self.assertRaises(PermissionError):
                check_query_permissions(self.collection, self.specifyuser, fields)

    def test_dwca_preserves_filter_on_media_field(self):
        co = self.collectionobjects[0]
        Collectionobjectattachment.objects.create(
            collectionobject=co, attachment=self.attachments[0], ordinal=0,
            collectionmemberid=self.collection.id,
        )
        Collectionobjectattachment.objects.create(
            collectionobject=co, attachment=self.attachments[1], ordinal=1,
            collectionmemberid=self.collection.id,
        )
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl='https://external.example/image.jpg'
        )
        definition = '''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="1" value="" isNot="false"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.resourceURL"
                  isRelFld="false" oper="1" value="https://external.example/image.jpg" isNot="false"
                  term="http://rs.tdwg.org/dwc/terms/associatedMedia"/>
            </query></queries>
          </core>
        </definition>'''
        with TemporaryDirectory() as directory, \
             patch('specifyweb.backend.export.dwca.session_context',
                   TestAttachmentResourceURLResults.test_session_context), \
             patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
            path = Path(directory) / 'export.zip'
            make_dwca(
                self.collection, self.specifyuser, definition, str(path),
            )
            with ZipFile(path) as archive, archive.open('occurrence.csv') as exported:
                self.assertEqual(
                    list(csv.reader(io.TextIOWrapper(exported))),
                    [[str(co.id), 'https://external.example/image.jpg']],
                )

    def test_dwca_multimedia_extension_retains_one_row_per_attachment(self):
        co = self.collectionobjects[0]
        for ordinal, attachment in enumerate(self.attachments[:2]):
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
        Attachment.objects.filter(id=self.attachments[0].id).update(
            resourceurl='https://external.example/image.jpg'
        )
        definition = '''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
            </query></queries>
          </core>
          <extension rowType="http://rs.tdwg.org/ac/terms/Multimedia">
            <queries><query contextTableId="1" name="media.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.resourceURL"
                  isRelFld="false" oper="8" value="" isNot="false"
                  term="http://rs.tdwg.org/dwc/terms/associatedMedia"/>
            </query></queries>
          </extension>
        </definition>'''
        with TemporaryDirectory() as directory, \
             patch('specifyweb.backend.export.dwca.session_context',
                   TestAttachmentResourceURLResults.test_session_context), \
             patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
            path = Path(directory) / 'export.zip'
            make_dwca(self.collection, self.specifyuser, definition, str(path))
            with ZipFile(path) as archive, archive.open('media.csv') as exported:
                rows = list(csv.reader(io.TextIOWrapper(exported)))
        self.assertCountEqual(
            [row for row in rows if row[0] == str(co.id)],
            [[str(co.id), self.expected[0][1]], [str(co.id), self.expected[1][1]]],
        )

    def test_dwca_multimedia_scalar_fields_resolve_both_attachment_sources(self):
        co = self.collectionobjects[0]
        external_url = 'https://external.example/image.jpg'
        external = Attachment.objects.create(
            origfilename='external.jpg', resourceurl=external_url,
            attachmentlocation=None,
        )
        for ordinal, attachment in enumerate((external, self.attachments[3])):
            Collectionobjectattachment.objects.create(
                collectionobject=co, attachment=attachment, ordinal=ordinal,
                collectionmemberid=self.collection.id,
            )
        definition = '''<definition>
          <core rowType="http://rs.tdwg.org/dwc/terms/Occurrence">
            <queries><query contextTableId="1" name="occurrence.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
            </query></queries>
          </core>
          <extension rowType="http://rs.tdwg.org/ac/terms/Multimedia">
            <queries><query contextTableId="1" name="media.csv">
              <id stringId="1.collectionobject.collectionobjectid" isRelFld="false"
                  oper="8" value="" isNot="false"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.resourceURL"
                  isRelFld="false" oper="8" value="" isNot="false"
                  term="http://rs.tdwg.org/ac/terms/accessURI"/>
              <field stringId="1,111-collectionObjectAttachments,41.attachment.attachmentLocation"
                  isRelFld="false" oper="8" value="" isNot="false"
                  term="http://purl.org/dc/terms/references"/>
            </query></queries>
          </extension>
        </definition>'''
        with TemporaryDirectory() as directory, \
             patch('specifyweb.backend.export.dwca.session_context',
                   TestAttachmentResourceURLResults.test_session_context), \
             patch('specifyweb.backend.stored_queries.execution.set_group_concat_max_len'):
            path = Path(directory) / 'export.zip'
            make_dwca(self.collection, self.specifyuser, definition, str(path))
            with ZipFile(path) as archive, archive.open('media.csv') as exported:
                rows = list(csv.reader(io.TextIOWrapper(exported)))
        managed_url = self.expected[3][1]
        self.assertCountEqual(
            [row for row in rows if row[0] == str(co.id)],
            [[str(co.id), external_url, external_url],
             [str(co.id), managed_url, managed_url]],
        )
