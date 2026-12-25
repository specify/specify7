from unittest.mock import patch

from specifyweb.backend.bulk_copy.bulk_delete_task import bulk_delete_task
from specifyweb.backend.stored_queries import models as query_models
from specifyweb.backend.stored_queries.tests.test_views.raw_query import get_simple_query
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.specify.models import Collectionobject


class TestBulkDeleteTask(SQLAlchemySetup):
    def setUp(self):
        super().setUp()
        # Use the same test transaction for the query and the Django deletes.
        self.enterContext(
            patch.object(query_models, "session_context", type(self).test_session_context)
        )

    def run_delete(self, query=None, ids=None):
        bulk_delete_task(
            self.collection.id,
            self.specifyuser.id,
            self.agent.id,
            "CollectionObject",
            [] if ids is None else ids,
            query,
        )

    def assert_deleted(self, *deleted):
        self.assertCountEqual(
            Collectionobject.objects.values_list("id", flat=True),
            [obj.id for obj in self.collectionobjects if obj not in deleted],
        )

    def test_deletes_only_records_matching_the_query(self):
        target = self.collectionobjects[1]
        query = get_simple_query(self.specifyuser)
        query["fields"][0].update(operstart=1, startvalue=target.catalognumber)

        self.run_delete(query)

        self.assert_deleted(target)
