from unittest.mock import patch

from specifyweb.backend.stored_queries import execution
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec, UnavailableQueryField
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.specify.api.crud import post_resource
from specifyweb.specify.datamodel import datamodel

from .raw_query import get_simple_query


class TestPrivateFields(SQLAlchemySetup):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.specifyuser)
        self.enterContext(patch.object(
            execution.models, 'session_context', side_effect=type(self).test_session_context
        ))

    def user_query(self, field, *, related=False):
        user = datamodel.get_table_strict('SpecifyUser')
        root = datamodel.get_table_strict('Agent') if related else user
        path = f'{root.tableId},{user.tableId}' if related else str(root.tableId)
        query = get_simple_query(self.specifyuser)
        query.update(contextname=root.name, contexttableid=root.tableId)
        query['fields'][0].update(
            tablelist=path, fieldname=field, stringid=f'{path}.specifyuser.{field}'
        )
        return query

    def run_query(self, query, **headers):
        return self.client.post(
            '/stored_query/ephemeral/', query, content_type='application/json', **headers
        )

    def test_saved_and_live_queries_reject_passwords(self):
        query = self.user_query('password')
        self.assertEqual(self.run_query(query).status_code, 400)
        saved = post_resource(self.collection, self.agent, 'spquery', query)
        self.assertEqual(self.client.get(f'/stored_query/query/{saved.id}/').status_code, 400)

    def test_related_fields(self):
        names = self.run_query(self.user_query('name', related=True))
        self.assertIn(self.specifyuser.name, [row[1] for row in names.json()['results']])
        query = self.user_query('Password', related=True)
        query['fields'][0].update(isdisplay=False, sorttype=1, startvalue='example')
        self.assertEqual(self.run_query(query).status_code, 400)
        self.assertEqual(self.run_query(query, HTTP_SPECIFY_STATISTIC='true').status_code, 400)
        with self.assertRaises(UnavailableQueryField):
            QueryFieldSpec.from_path(['Agent', 'specifyUser', 'password'])

    def test_export_rejects_passwords_before_writing(self):
        with (
            patch.object(execution, 'query_to_csv') as export,
            self.assertLogs(execution.logger, level='ERROR'),
            self.assertRaises(UnavailableQueryField),
        ):
            execution.do_export(
                self.user_query('password'), self.collection, self.specifyuser, 'test.csv', 'csv', None
            )
        export.assert_not_called()
