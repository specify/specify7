import json
from unittest.mock import patch

from specifyweb.backend.bulk_copy.bulk_delete_task import bulk_delete_task
from specifyweb.backend.notifications.models import Message
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.backend.permissions.permissions import NoMatchingRuleException
from specifyweb.backend.stored_queries import execution, models as query_models
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec
from specifyweb.backend.stored_queries.tests.test_views.raw_query import get_simple_query
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.specify.models import Agent, Collectionobject, Recordset, Specifyuser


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

    def test_rejects_an_agent_unlinked_from_the_requesting_user(self):
        Agent.objects.filter(pk=self.agent.pk).update(specifyuser=None)

        with self.assertRaises(Agent.DoesNotExist):
            self.run_delete(get_simple_query(self.specifyuser))

        self.assert_deleted()

    def test_current_user_filter_uses_requester_instead_of_query_owner(self):
        owner = Specifyuser.objects.create(
            name="query-owner", isloggedin=False, isloggedinreport=False
        )
        owner_agent = Agent.objects.create(
            agenttype=0, division=self.division, specifyuser=owner, lastname="Owner"
        )
        target, other = self.collectionobjects[:2]
        Collectionobject.objects.filter(pk=target.pk).update(createdbyagent=self.agent)
        Collectionobject.objects.filter(pk=other.pk).update(createdbyagent=owner_agent)
        query = get_simple_query(owner)
        creator = QueryFieldSpec.from_path(
            ["CollectionObject", "createdByAgent", "specifyUser", "name"]
        )
        query["fields"][0].update(
            creator.to_spquery_attrs(), operstart=1, startvalue="currentSpecifyUserName"
        )

        self.run_delete(query)

        self.assert_deleted(target)

    def test_deletes_selected_ids_without_running_a_query(self):
        first, second = self.collectionobjects[:2]
        with patch.object(query_models, "session_context") as session:
            self.run_delete(ids=[first.id, second.id])

        session.assert_not_called()
        self.assert_deleted(first, second)

    query_permissions = (
        ("/system/sp7/collection", "access"),
        ("/record/bulk_delete", "delete"),
        ("/querybuilder/query", "execute"),
        ("/table/collectionobject", "read"),
        ("/table/collectionobject", "delete"),
    )

    def grant_all_except(self, missing):
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()
        for resource, action in self.query_permissions:
            if (resource, action) != missing:
                UserPolicy.objects.create(
                    specifyuser=self.specifyuser,
                    collection=self.collection,
                    resource=resource,
                    action=action,
                )

    def test_checks_requester_permissions_again_when_job_runs(self):
        for missing in self.query_permissions:
            with self.subTest(missing=missing):
                self.grant_all_except(missing)

                with self.assertRaises(NoMatchingRuleException) as denied:
                    self.run_delete(get_simple_query(self.specifyuser))

                denial = denied.exception.denials[0]
                self.assertEqual(denial.userid, self.specifyuser.id)
                self.assertEqual((denial.resource, denial.action), missing)
                self.assert_deleted()

    def test_rejects_unauthorized_bulk_delete_before_queueing(self):
        self.client.force_login(self.specifyuser)
        self.grant_all_except(("/record/bulk_delete", "delete"))
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            enqueue.return_value.id = "task"
            response = self.client.post(
                "/bulk_copy/bulk_delete/CollectionObject/",
                {"ids": [self.collectionobjects[0].id]},
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 403)
        enqueue.assert_not_called()

    def test_queues_the_query_with_the_authenticated_user_and_agent(self):
        self.client.force_login(self.specifyuser)
        query = get_simple_query(self.specifyuser)
        query["specifyuser"] = None
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            enqueue.return_value.id = "task"
            response = self.client.post(
                "/bulk_copy/bulk_delete/CollectionObject/",
                {"ids": [], "query": query},
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200)
        enqueue.assert_called_once_with(
            [
                self.collection.id,
                self.specifyuser.id,
                self.agent.id,
                "CollectionObject",
                [],
                query,
            ]
        )

    def test_limits_query_to_record_set_and_selection(self):
        target, excluded = self.collectionobjects[:2]
        record_set = Recordset.objects.create(
            collectionmemberid=self.collection.id,
            dbtableid=Collectionobject.specify_model.tableId,
            name="Bulk delete",
            type=0,
            specifyuser=self.specifyuser,
        )
        for obj in (target, excluded):
            record_set.recordsetitems.create(recordid=obj.id)
        query = get_simple_query(self.specifyuser)
        query["recordsetid"] = record_set.id
        query["selection"] = {"mode": "exclude", "ids": [excluded.id]}

        self.run_delete(query)

        self.assert_deleted(target)

    def test_preserves_search_synonyms_when_resolving_the_query(self):
        query = get_simple_query(self.specifyuser)
        query["searchsynonymy"] = True
        with patch.object(
            execution, "search_on_synonyms", wraps=execution.search_on_synonyms
        ) as search:
            self.run_delete(query)

        search.assert_called_once()

    def test_rejects_queries_without_a_matching_record_scope(self):
        query = get_simple_query(self.specifyuser)
        agent_field = QueryFieldSpec.from_path(["Agent", "lastName"])
        for changes in (
            {"fields": []},
            {"fields": [{**query["fields"][0], **agent_field.to_spquery_attrs()}]},
            {"contexttableid": Agent.specify_model.tableId},
            {"collectionid": self.collection.id + 1},
            {"selectdistinct": True},
            {"countonly": True},
            {"smushed": True},
        ):
            with self.subTest(changes=changes):
                with patch.object(query_models, "session_context") as session:
                    with self.assertRaises(ValueError):
                        self.run_delete({**query, **changes})
                    session.assert_not_called()
                self.assert_deleted()

    def test_success_message_counts_the_records_resolved_by_the_query(self):
        self.run_delete(get_simple_query(self.specifyuser))

        message = Message.objects.filter(user=self.specifyuser).latest("id")
        content = json.loads(message.content)
        self.assertEqual(content["type"], "bulk-delete-succeeded")
        self.assertEqual(content["count"], len(self.collectionobjects))
