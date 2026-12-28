from datetime import date, datetime

from django.conf import settings
from django.db import transaction
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from specifyweb.specify.models import Collection, Collectionobject, Recordset, Recordsetitem, Spappresource, Spappresourcedata, Spappresourcedir
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.backend.stored_queries import models as query_models
from specifyweb.backend.stored_queries.execution import build_query, execute
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.backend.stored_queries.tests.utils import make_query_fields_test, make_query_test
from specifyweb.specify.tests.test_api import ApiTransactionTests


class PublishingVisibilityTransactionTests(ApiTransactionTests):
    def test_feed_references_are_resolved_when_the_built_query_executes(self):
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource='%', action='%',
        )
        self.assertFalse(self.specifyuser.is_admin())
        common_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=common_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        feed_data = Spappresourcedata.objects.create(
            spappresource=feed,
            data=b'<feed><item definition="OldDefinition" metadata="OldMetadata"/></feed>',
        )
        directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        ordinary = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name='OrdinaryFeedResource', mimetype='text/xml',
        )
        ordinary_data = Spappresourcedata.objects.create(
            spappresource=ordinary, data=b'ordinary',
        )

        engine = create_engine(settings.SA_TEST_DB_URL)
        self.addCleanup(engine.dispose)
        with sessionmaker(bind=engine)() as session:
            queries = []
            for table_name, path in (
                ('SpAppResource', ['name']),
                ('SpAppResourceData', ['data']),
            ):
                table, fields = make_query_fields_test(table_name, [path])
                query, _ = build_query(
                    session, self.collection, self.specifyuser, table.tableId, fields,
                )
                queries.append((table_name, query))

            with transaction.atomic():
                feed_data.data = (
                    b'<feed><item definition="NewFeedDefinition" '
                    b'metadata="NewFeedMetadata"/></feed>'
                )
                feed_data.save(update_fields=['data'])
                protected_rows = []
                for name in ('NewFeedDefinition', 'NewFeedMetadata'):
                    resource = Spappresource.objects.create(
                        spappresourcedir=directory, specifyuser=self.specifyuser,
                        level=0, name=name, mimetype='text/xml',
                    )
                    data = Spappresourcedata.objects.create(
                        spappresource=resource, data=b'protected',
                    )
                    protected_rows.append((resource, data))

            for table_name, query in queries:
                with self.subTest(table=table_name):
                    rows = list(query)
                    result_ids = {row[0] for row in rows}
                    expected_ids = (
                        {ordinary.id}
                        if table_name == 'SpAppResource'
                        else {ordinary_data.id}
                    )
                    self.assertTrue(expected_ids.issubset(result_ids))
                    protected_ids = {
                        resource.id if table_name == 'SpAppResource' else data.id
                        for resource, data in protected_rows
                    }
                    self.assertTrue(result_ids.isdisjoint(protected_ids))

    def test_newly_committed_publishing_resources_are_excluded(self):
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource='%', action='%',
        )
        directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        ordinary = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name='Ordinary', mimetype=None,
        )
        ordinary_data = Spappresourcedata.objects.create(spappresource=ordinary, data=b'ordinary')
        orphan_data = Spappresourcedata.objects.create(data=b'orphan')
        existing = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        protected_rows = [(
            existing, Spappresourcedata.objects.create(spappresource=existing, data=b'protected'),
        )]
        reclassified = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name='Reclassified', mimetype='text/xml',
        )
        reclassified_data = Spappresourcedata.objects.create(
            spappresource=reclassified, data=b'protected',
        )

        engine = create_engine(settings.SA_TEST_DB_URL)
        self.addCleanup(engine.dispose)
        with sessionmaker(bind=engine)() as session:
            queries = []
            for table_name, path in (
                ('SpAppResource', ['name']),
                ('SpAppResource', ['spAppResourceDatas', 'data']),
                ('SpAppResourceData', ['spAppResource', 'name']),
                ('SpAppResourceData', ['data']),
                ('SpAppResourceDir', ['spPersistedAppResources', 'spAppResourceDatas', 'data']),
            ):
                table, fields = make_query_fields_test(table_name, [path])
                query, _ = build_query(
                    session, self.collection, self.specifyuser, table.tableId, fields,
                )
                queries.append((table_name, path, query))

            with transaction.atomic():
                reclassified.mimetype = 'application/vnd.specify.dwca+xml'
                reclassified.save(update_fields=['mimetype'])
                protected_rows.append((reclassified, reclassified_data))
                for name, mimetype in (
                    ('eXpOrTfEeD', 'text/xml'),
                    ('Definition', 'APPLICATION/VND.SPECIFY.DWCA+XML'),
                ):
                    protected = Spappresource.objects.create(
                        spappresourcedir=directory, specifyuser=self.specifyuser,
                        level=0, name=name, mimetype=mimetype,
                    )
                    protected_data = Spappresourcedata.objects.create(
                        spappresource=protected, data=b'protected',
                    )
                    protected_rows.append((protected, protected_data))

            for protected, protected_data in protected_rows:
                self.assertIsNotNone(session.query(query_models.SpAppResource._id).filter_by(
                    _id=protected.id,
                ).first())
                self.assertIsNotNone(session.query(query_models.SpAppResourceData._id).filter_by(
                    _id=protected_data.id,
                ).first())
            for table_name, path, query in queries:
                with self.subTest(table=table_name, path=path):
                    rows = list(query)
                    ids = {row[0] for row in rows}
                    if table_name == 'SpAppResource':
                        self.assertIn(ordinary.id, ids)
                        self.assertTrue(ids.isdisjoint(resource.id for resource, _ in protected_rows))
                        if path[-1] == 'data':
                            self.assertTrue(all('protected' not in str(row[1]) for row in rows))
                    elif table_name == 'SpAppResourceData':
                        self.assertIn(ordinary_data.id, ids)
                        self.assertIn(orphan_data.id, ids)
                        self.assertTrue(ids.isdisjoint(data.id for _, data in protected_rows))
                    else:
                        self.assertIn(directory.id, ids)
                        values = [str(row[1]) for row in rows]
                        self.assertTrue(any('ordinary' in value for value in values), values)
                        self.assertTrue(all('protected' not in value for value in values))


class TestExecute(SQLAlchemySetup):
    def test_publishing_resources_are_filtered_from_queries_for_non_admins(self):
        other_collection = Collection.objects.create(
            catalognumformatname='test', collectionname='OtherCollection',
            isembeddedcollectingevent=False, discipline=self.discipline,
        )
        directory = Spappresourcedir.objects.create(
            collection=self.collection, discipline=self.discipline, ispersonal=False,
        )
        feed_directory = Spappresourcedir.objects.create(ispersonal=False)
        feed = Spappresource.objects.create(
            spappresourcedir=feed_directory, specifyuser=self.specifyuser,
            level=0, name='ExportFeed', mimetype='text/xml',
        )
        Spappresourcedata.objects.create(
            spappresource=feed,
            data=(
                f'<feed><item filename="one.zip" days="1" collectionid="{self.collection.id}" '
                f'userid="{self.specifyuser.id}" definition="ReferencedDwcaDefinition" '
                'metadata="ReferencedMetadata"/>'
                f'<item filename="two.zip" days="1" collectionid="{other_collection.id}" '
                f'userid="{self.specifyuser.id}" definition="UnrelatedDefinition" '
                'metadata="UnrelatedMetadata"/></feed>'
            ).encode(),
        )
        protected_data_ids = set()
        protected_resource_ids = set()
        for name, mimetype, protected in (
            ('ExportFeed', 'text/xml', True),
            ('ExportFeed ', 'text/xml', True),
            ('ÉxportFeed', 'text/xml', True),
            ('Definition', 'application/vnd.specify.dwca+xml', True),
            ('ReferencedDwcaDefinition', 'text/xml', True),
            ('ReferencedMetadata', 'text/xml', True),
            ('UnrelatedDefinition', 'text/xml', False),
            ('Other', 'text/xml', False),
        ):
            resource = Spappresource.objects.create(
                spappresourcedir=directory, specifyuser=self.specifyuser,
                level=0, name=name, mimetype=mimetype,
            )
            if protected:
                protected_resource_ids.add(resource.id)
            data = Spappresourcedata.objects.create(spappresource=resource, data=b'<xml/>')
            if protected:
                protected_data_ids.add(data.id)

        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource='%', action='%',
        )
        for table_name, path in (
            ('SpAppResource', ['name']),
            ('SpAppResourceData', ['spAppResource', 'name']),
            ('SpAppResourceDir', ['spPersistedAppResources', 'name']),
        ):
            table, fields = make_query_fields_test(table_name, [path])
            with self.subTest(table=table_name), TestExecute.test_session_context() as session:
                result = execute(
                    session, self.collection, self.specifyuser, table.tableId,
                    distinct=False, series=False, search_synonymy=False,
                    count_only=False, query_fields=fields, limit=0, offset=0,
                )
                names = {row[1] for row in result['results']}
                self.assertIn('Other', names)
                self.assertIn('UnrelatedDefinition', names)
                self.assertNotIn('ExportFeed', names)
                self.assertNotIn('Definition', names)
                self.assertNotIn('ReferencedDwcaDefinition', names)
                self.assertNotIn('ReferencedMetadata', names)
                if table_name == 'SpAppResource':
                    self.assertTrue(
                        protected_resource_ids.isdisjoint(
                            row[0] for row in result['results']
                        )
                    )
                if table_name == 'SpAppResourceData':
                    self.assertTrue(
                        protected_data_ids.isdisjoint(row[0] for row in result['results'])
                    )

        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None, resource='%', action='%',
        )
        table, fields = make_query_fields_test('SpAppResource', [['name']])
        with TestExecute.test_session_context() as session:
            result = execute(
                session, self.collection, self.specifyuser, table.tableId,
                distinct=False, series=False, search_synonymy=False,
                count_only=False, query_fields=fields, limit=0, offset=0,
            )
        self.assertTrue({'ExportFeed', 'Definition', 'Other'}.issubset(
            {row[1] for row in result['results']}
        ))

    def _execute_catalog_number_in_query(self, value, format_name=None):
        table, query_fields = make_query_fields_test(
            "Collectionobject", [["catalognumber"]]
        )
        query_fields = [
            query_fields[0]._replace(
                op_num=10,
                value=value,
                format_name=format_name,
            )
        ]

        with TestExecute.test_session_context() as session:
            return execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                search_synonymy=False,
                distinct=False,
                series=False,
                count_only=False,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

    def _set_catalog_numbers(self, numbers):
        for co, number in zip(self.collectionobjects, numbers):
            self._update(co, dict(catalognumber=number))

    def _make_numeric_cos(self):
        Collectionobject.objects.all().delete()

        collectionobjects = self.make_co(10)

        for _id, co in enumerate(collectionobjects):
            self._update(co, dict(catalognumber=str(_id + 1).rjust(3, "0")))
            co.refresh_from_db()

        collectionobjects[3].delete()  # 004
        collectionobjects[7].delete()  # 008

        return collectionobjects

    def _populate_text1(self):
        self._update(self.collectionobjects[0], dict(text1="G1"))
        self._update(self.collectionobjects[1], dict(text1="G1"))
        self._update(self.collectionobjects[2], dict(text1="G1"))

        self._update(self.collectionobjects[3], dict(text1="G2"))
        self._update(self.collectionobjects[4], dict(text1="G2"))

    def test_simple_query(self):

        table, query_fields = make_query_fields_test(
            "Collectionobject", [["catalognumber"]]
        )

        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=False,
                series=False,
                search_synonymy=False,
                count_only=False,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

        self.assertEqual(
            {
                "results": [
                    (self.collectionobjects[0].id, "num-0"),
                    (self.collectionobjects[1].id, "num-1"),
                    (self.collectionobjects[2].id, "num-2"),
                    (self.collectionobjects[3].id, "num-3"),
                    (self.collectionobjects[4].id, "num-4"),
                ]
            },
            result,
        )

    def test_simple_query_count(self):
        table, query_fields = make_query_fields_test(
            "Collectionobject", [["catalognumber"]]
        )

        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=False,
                series=False,
                search_synonymy=False,
                count_only=True,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

        self.assertEqual(result, {"count": 5})

    def test_simple_query_distinct(self):
        table, query_fields = make_query_fields_test("Collectionobject", [["text1"]])

        self._populate_text1()

        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=True,
                series=False,
                search_synonymy=False,
                count_only=False,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

        self.assertEqual(
            result,
            {
                "results": [
                    (
                        f"{self.collectionobjects[0].id},{self.collectionobjects[1].id},{self.collectionobjects[2].id}",
                        "G1",
                    ),
                    (
                        f"{self.collectionobjects[3].id},{self.collectionobjects[4].id}",
                        "G2",
                    ),
                ]
            },
        )

    def test_simple_query_distinct_count(self):
        table, query_fields = make_query_fields_test("Collectionobject", [["text1"]])

        self._populate_text1()

        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=True,
                series=False,
                search_synonymy=False,
                count_only=True,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

        self.assertEqual(result, {"count": 2})

    def test_simple_query_recordset_limit(self):

        table, query_fields = make_query_fields_test(
            "Collectionobject", [["catalognumber"], ["text1"]]
        )

        self._populate_text1()

        test_rs = Recordset.objects.create(
            collectionmemberid=self.collection.id,
            dbtableid=table.tableId,
            name="TestCoRS",
            specifyuser=self.specifyuser,
            type=0,
        )

        for i, co in enumerate(self.collectionobjects[:2]):
            Recordsetitem.objects.create(recordset=test_rs, recordid=co.id)

        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                series=False,
                search_synonymy=False,
                count_only=False,
                query_fields=query_fields,
                limit=3,
                offset=0,
                recordsetid=test_rs.id,
                distinct=False,
            )

            result_count_only = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=False,
                series=False,
                search_synonymy=False,
                count_only=True,
                query_fields=query_fields,
                limit=3,
                offset=0,
                recordsetid=test_rs.id,
            )

        self.assertEqual(
            {
                "results": [
                    (self.collectionobjects[0].id, "num-0", "G1"),
                    (self.collectionobjects[1].id, "num-1", "G1"),
                ],
            },
            result,
        )

        self.assertEqual(result_count_only, dict(count=2))

    def test_related_date_part_query_fields(self):
        self._update(
            self.collectingevent,
            {
                "startdate": datetime(1999, 3, 15),
                "startdateprecision": 1,
            },
        )
        for collectionobject in self.collectionobjects:
            self._update(collectionobject, {"collectingevent": self.collectingevent})

        table, query_fields = make_query_fields_test(
            "Collectionobject",
            [["collectingEvent", "startDate"]],
        )
        year_field = QueryFieldSpec.from_path(
            ("Collectionobject", "collectingEvent", "startDate")
        )._replace(date_part="Year")
        month_field = QueryFieldSpec.from_path(
            ("Collectionobject", "collectingEvent", "startDate")
        )._replace(date_part="Month")
        day_field = QueryFieldSpec.from_path(
            ("Collectionobject", "collectingEvent", "startDate")
        )._replace(date_part="Day")
        query_fields = [
            make_query_test(year_field),
            make_query_test(month_field),
            make_query_test(day_field),
        ]

        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=False,
                series=False,
                search_synonymy=False,
                count_only=False,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

        self.assertEqual(
            {
                "results": [
                    (collectionobject.id, 1999, 3, 15)
                    for collectionobject in self.collectionobjects
                ]
            },
            result,
        )

    def test_simple_query_series(self):
        table, query_fields = make_query_fields_test(
            "Collectionobject", [["catalognumber"]]
        )

        self.collectionobjects[2].delete()
        with TestExecute.test_session_context() as session:
            result = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=False,
                series=True,
                search_synonymy=False,
                count_only=False,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

            result_count_only = execute(
                session,
                self.collection,
                self.specifyuser,
                table.tableId,
                distinct=False,
                series=True,
                search_synonymy=False,
                count_only=True,
                query_fields=query_fields,
                limit=0,
                offset=0,
            )

        self.assertEqual(
            result,
            {
                "results": [
                    [
                        f"{self.collectionobjects[0].id},{self.collectionobjects[1].id}",
                        "num-0 - num-1",
                    ],
                    [
                        f"{self.collectionobjects[3].id},{self.collectionobjects[4].id}",
                        "num-3 - num-4",
                    ],
                ]
            },
        )

        self.assertEqual(result_count_only, dict(count=2))

    def test_in_operator_supports_catalog_number_ranges(self):
        self._update(self.collection, dict(catalognumformatname="CatalogNumberNumeric"))

        numbers = ("33040", "33043", "33049", "352000", "352026")
        self._set_catalog_numbers(number.zfill(9) for number in numbers)
        expected_ids = [co.id for co in self.collectionobjects[: len(numbers)]]

        result = self._execute_catalog_number_in_query(
            "33043-33049, 352000-26, 33040"
        )

        self.assertCountEqual([row[0] for row in result["results"]], expected_ids)

    def test_in_operator_supports_descending_numeric_shorthand_ranges(self):
        self._update(self.collection, dict(catalognumformatname="CatalogNumberNumeric"))

        Collectionobject.objects.all().delete()
        collectionobjects = self.make_co(10)
        for number, co in enumerate(collectionobjects, start=1):
            self._update(co, dict(catalognumber=str(number).zfill(9)))

        result = self._execute_catalog_number_in_query("6-1, 10-7")

        self.assertCountEqual(
            [row[0] for row in result["results"]],
            [co.id for co in collectionobjects],
        )

    def test_in_operator_supports_year_catalog_number_ranges(self):
        self._update(self.collection, dict(catalognumformatname="CatalogNumber"))
        self._set_catalog_numbers(
            (
                "2025-000001",
                "2025-000010",
                "2025-000028",
                "2025-000049",
                "2024-000010",
            )
        )

        result = self._execute_catalog_number_in_query(
            "2025-000001-10, 2025-000028-2025-000049"
        )

        self.assertCountEqual(
            [row[0] for row in result["results"]],
            [co.id for co in self.collectionobjects[:4]],
        )

    def test_in_operator_supports_year_catalog_number_descending_shorthand(self):
        current_year = date.today().year

        self._update(
            self.collection, dict(catalognumformatname="CatalogNumberAlphaNumByYear")
        )
        Collectionobject.objects.all().delete()
        collectionobjects = self.make_co(10)
        for number, co in enumerate(collectionobjects, start=1):
            self._update(co, dict(catalognumber=f"{current_year}-{number:06d}"))

        result = self._execute_catalog_number_in_query("6-1, 10-7")

        self.assertCountEqual(
            [row[0] for row in result["results"]],
            [co.id for co in collectionobjects],
        )

    def test_in_operator_uses_selected_catalog_number_formatter(self):
        self._update(self.collection, dict(catalognumformatname="CatalogNumberNumeric"))
        self._update(
            self.collectionobjecttype,
            dict(catalognumberformatname="CatalogNumberAlphaNumByYear"),
        )
        self._set_catalog_numbers(
            (
                "2026-000001",
                "2026-000010",
                "2025-000010",
                "000000123",
                "000000124",
            )
        )

        result = self._execute_catalog_number_in_query(
            "2026-000001-10",
            format_name="CatalogNumberAlphaNumByYear",
        )

        self.assertCountEqual(
            [row[0] for row in result["results"]],
            [self.collectionobjects[0].id, self.collectionobjects[1].id],
        )
