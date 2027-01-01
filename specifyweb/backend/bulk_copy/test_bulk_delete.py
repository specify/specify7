import json
from unittest.mock import Mock, call, patch

from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db.models.deletion import ProtectedError
from django.http import Http404
from django.test import override_settings
from jsonschema import Draft4Validator
from kombu.exceptions import OperationalError
from redis.exceptions import RedisError
from requests import ConnectionError as AssetConnectionError

from specifyweb.backend.attachment_gw import views as attachment_gateway
from specifyweb.backend.bulk_copy.bulk_delete_task import (
    bulk_delete_task,
    do_bulk_delete,
    query_target_digest,
)
from specifyweb.backend.bulk_copy.views import _bulk_delete_status_key
from specifyweb.backend.businessrules.rules.attachment_rules import delete_unused_attachment_file
from specifyweb.backend.businessrules.rules.cogtype_rules import SYSTEM_COGTYPES_PICKLIST
from specifyweb.backend.cache.redis.connect import RedisConnection, RedisString
from specifyweb.backend.notifications.models import Message
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.backend.permissions.permissions import NoMatchingRuleException
from specifyweb.backend.stored_queries import models as query_models
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec
from specifyweb.backend.stored_queries.tests.test_views.raw_query import get_simple_query
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from specifyweb.backend.workbench.upload import auditcodes
from specifyweb.specify.models import (
    Agent,
    Attachment,
    Attachmenttag,
    Collection,
    Collectionobject,
    Collectionobjectattachment,
    Collectionobjectattribute,
    Collectionobjectgroup,
    Collectionobjectgroupjoin,
    Collectionobjectgrouptype,
    Collectionobjecttype,
    Container,
    Determination,
    Discipline,
    Locality,
    Otheridentifier,
    Picklist,
    Picklistitem,
    Project,
    Recordset,
    Referencework,
    Spauditlog,
    Specifyuser,
    Spexportschema,
    Spexportschemaitem,
    Spquery,
    Spqueryfield,
    Taxon,
    Taxontreedef,
    Taxontreedefitem,
)
from specifyweb.specify.models_utils.schema import generate_openapi_for_tables


class TestBulkDeleteTask(SQLAlchemySetup):
    def setUp(self):
        super().setUp()
        # Use the same test transaction for the query and the Django deletes.
        self.enterContext(
            patch.object(query_models, "session_context", type(self).test_session_context)
        )

    def run_delete(self, query=None, ids=None, *, related_digest=None):
        bulk_delete_task(
            self.collection.id,
            self.specifyuser.id,
            self.agent.id,
            "CollectionObject",
            [] if ids is None else ids,
            query,
            related_digest=related_digest,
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

        with self.assertRaisesRegex(ValueError, "Agent .* unavailable"):
            self.run_delete(get_simple_query(self.specifyuser))

        self.assert_deleted()

    def test_missing_collection_or_agent_notifies_the_requester(self):
        for collection_id, agent_id, reason in (
            (-1, self.agent.id, "Collection -1 not found"),
            (self.collection.id, -1, "Agent -1 unavailable"),
        ):
            with self.subTest(reason=reason):
                messages = Message.objects.filter(user=self.specifyuser)
                before = messages.count()
                with self.assertRaisesRegex(ValueError, reason):
                    bulk_delete_task(
                        collection_id, self.specifyuser.id, agent_id,
                        "CollectionObject", [self.collectionobjects[0].id],
                    )
                self.assertEqual(messages.count(), before + 1)
                content = messages.latest("id").content
                self.assertEqual(json.loads(content)["type"], "bulk-delete-failed")
                self.assertNotIn(reason, content)
                self.assert_deleted()

    def test_unknown_table_fails_the_worker_without_an_http_error(self):
        with self.assertRaisesRegex(ValueError, "Unknown bulk delete table"):
            do_bulk_delete(self.collection, self.agent, "UnknownTable", [1])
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

    def test_admin_only_tables_require_more_than_table_delete_permission(self):
        self.grant_all_except(None)
        self.assertFalse(self.specifyuser.is_admin())
        for model in ("Discipline", "UniquenessRule", "UniquenessRuleField"):
            for action in ("read", "delete"):
                UserPolicy.objects.create(
                    specifyuser=self.specifyuser, collection=self.collection,
                    resource=f"/table/{model.lower()}", action=action,
                )
            with self.subTest(model=model), patch.object(bulk_delete_task, "apply_async") as enqueue:
                ids = [self.discipline.pk]
                self.assertEqual(self.check_blockers(model, ids=ids).status_code, 403)
                response = self.client.post(
                    f"/bulk_copy/bulk_delete/{model}/", {"ids": ids}, content_type="application/json"
                )
                self.assertEqual(response.status_code, 403)
                enqueue.assert_not_called()
                with self.assertRaises(PermissionDenied):
                    do_bulk_delete(self.collection, self.agent, model, ids)

    def test_missing_delete_grant_blocks_preview_and_submission(self):
        for missing in (
            ("/record/bulk_delete", "delete"),
            ("/table/collectionobject", "delete"),
            ("/table/collectionobject", "read"),
        ):
            self.grant_all_except(missing)
            for body in (
                {"ids": [self.collectionobjects[0].id]},
                {"ids": [], "query": get_simple_query(self.specifyuser)},
            ):
                with self.subTest(missing=missing, selection=bool(body["ids"])):
                    self.assertEqual(self.check_blockers(**body).status_code, 403)
                    with patch.object(bulk_delete_task, "apply_async") as enqueue:
                        response = self.client.post(
                            "/bulk_copy/bulk_delete/CollectionObject/",
                            body,
                            content_type="application/json",
                        )
                    self.assertEqual(response.status_code, 403)
                    enqueue.assert_not_called()
        self.assert_deleted()

    def queue_delete(self, table="CollectionObject", **body):
        self.client.force_login(self.specifyuser)
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            response = self.client.post(
                f"/bulk_copy/bulk_delete/{table}/",
                body or {"ids": [self.collectionobjects[0].id]},
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200)
        task_id = response.json()["task_id"]
        key = _bulk_delete_status_key(self.collection.id, self.specifyuser.id, task_id)
        self.addCleanup(RedisString(RedisConnection()).delete, key)
        enqueue.assert_called_once()
        self.assertEqual(enqueue.call_args.kwargs["task_id"], task_id)
        return task_id, enqueue.call_args.args[0]

    def test_openapi_describes_the_queued_bulk_delete(self):
        spec = generate_openapi_for_tables()
        post = spec["paths"]["/bulk_copy/bulk_delete/collectionobject/"]["post"]
        request = post["requestBody"]["content"]["application/json"]["schema"]
        validator = Draft4Validator({**request, "components": spec["components"]})
        response = post["responses"]["200"]["content"]["application/json"]["schema"]
        first = self.collectionobjects[0]
        query = get_simple_query(self.specifyuser)
        record_set = self.make_record_set(first)
        Otheridentifier.objects.create(
            collectionobject=first, collectionmemberid=self.collection.id, identifier="test"
        )
        for body in (
            {"ids": [first.pk]},
            {"ids": [], "query": query},
            {"record_set_id": record_set.pk},
        ):
            with self.subTest(body=body):
                preview = self.check_blockers(**body).json()
                body["related_digest"] = preview["related_digest"]
                if "target_digest" in preview:
                    body["target_digest"] = preview["target_digest"]
                validator.validate(body)
                task_id, _ = self.queue_delete(**body)
                Draft4Validator(response).validate({"task_id": task_id})
        for invalid in (
            {},
            {"ids": [0]},
            {"ids": [1.5]},
            {"ids": [first.pk, first.pk]},
            {"ids": [first.pk], "query": query},
            {"query": {}},
            {"record_set_id": record_set.pk},
        ):
            with self.subTest(invalid=invalid):
                self.assertFalse(validator.is_valid(invalid))

    def test_queues_the_query_with_the_authenticated_user_and_agent(self):
        query = get_simple_query(self.specifyuser)
        query["specifyuser"] = None
        _, args = self.queue_delete(ids=[], query=query)
        self.assertEqual(
            args,
            [
                self.collection.id,
                self.specifyuser.id,
                self.agent.id,
                "CollectionObject",
                [],
                query,
                None,
                None,
                None,
            ],
        )

    def test_missing_agent_cannot_preview_or_submit_a_delete(self):
        self.client.force_login(self.specifyuser)
        Agent.objects.filter(pk=self.agent.pk).update(specifyuser=None)
        preview = self.check_blockers(ids=[self.collectionobjects[0].id])
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            response = self.client.post(
                "/bulk_copy/bulk_delete/CollectionObject/",
                {"ids": [self.collectionobjects[0].id]},
                content_type="application/json",
            )
        self.assertEqual(preview.status_code, 403)
        self.assertEqual(response.status_code, 403)
        enqueue.assert_not_called()

    def assert_status_denied(self, task_id, expected_status=404):
        with patch.object(bulk_delete_task, "AsyncResult") as result:
            result.return_value.state = "PENDING"
            response = self.client.get(f"/bulk_copy/bulk_delete/status/{task_id}/")
        self.assertEqual(response.status_code, expected_status)
        result.assert_not_called()

    def test_status_is_private_to_the_user_who_queued_the_delete(self):
        task_id, _ = self.queue_delete()
        other = Specifyuser.objects.create(
            name="other-user", isloggedin=False, isloggedinreport=False
        )
        self._add_user_policy(other)
        Agent.objects.create(
            agenttype=0, division=self.division, specifyuser=other, lastname="Other"
        )
        self.client.force_login(other)
        self.assert_status_denied(task_id)

    def test_status_is_private_to_the_original_collection(self):
        task_id, _ = self.queue_delete()
        other = Collection.objects.create(
            collectionname="Other",
            catalognumformatname="test",
            discipline=self.discipline,
            isembeddedcollectingevent=False,
        )
        self.client.cookies["collection"] = str(other.pk)
        self.assert_status_denied(task_id)

    def test_status_rejects_unknown_jobs(self):
        self.client.force_login(self.specifyuser)
        self.assert_status_denied("unknown-task")

    def test_status_rechecks_permissions_after_submission(self):
        task_id, _ = self.queue_delete(ids=[], query=get_simple_query(self.specifyuser))
        for missing in self.query_permissions:
            with self.subTest(missing=missing):
                self.grant_all_except(missing)
                self.assert_status_denied(task_id, 403)

    def test_revoking_read_after_queueing_blocks_selected_delete_and_status(self):
        self.grant_all_except(None)
        ids = [self.collectionobjects[0].id]
        self.assertEqual(self.check_blockers(ids=ids).status_code, 200)
        task_id, args = self.queue_delete(ids=ids)
        self.grant_all_except(("/table/collectionobject", "read"))
        with self.subTest(stage="status"):
            self.assert_status_denied(task_id, 403)
        with self.subTest(stage="worker"):
            with self.assertRaises(NoMatchingRuleException):
                bulk_delete_task(*args)
        self.assert_deleted()

    def test_unlinked_agent_loses_access_to_job_status(self):
        task_id, _ = self.queue_delete()
        Agent.objects.filter(pk=self.agent.pk).update(specifyuser=None)
        self.assert_status_denied(task_id, 403)

    def test_non_admin_can_preview_queue_check_and_run_a_permitted_delete(self):
        self.grant_all_except(None)
        first, second = self.collectionobjects[:2]
        query = get_simple_query(self.specifyuser)
        query["fields"][0].update(operstart=1, startvalue=second.catalognumber)
        for body in ({"ids": [first.id]}, {"ids": [], "query": query}):
            with self.subTest(selection=bool(body["ids"])):
                check = self.check_blockers(**body)
                self.assertEqual(check.status_code, 200)
                self.assertEqual(check.json()["count"], 1)
                if not body["ids"]:
                    body["target_digest"] = check.json()["target_digest"]
                task_id, args = self.queue_delete(**body)
                with patch.object(bulk_delete_task, "AsyncResult") as result:
                    result.return_value.state = "PENDING"
                    result.return_value.info = None
                    status = self.client.get(f"/bulk_copy/bulk_delete/status/{task_id}/")
                    self.assertEqual(status.status_code, 200)
                    self.assertEqual(status.json()["taskstatus"], "PENDING")
                    result.assert_called_once_with(task_id)
                bulk_delete_task(*args)
        self.assert_deleted(first, second)

    def test_owner_sees_progress_without_worker_details(self):
        task_id, _ = self.queue_delete()
        with patch.object(bulk_delete_task, "AsyncResult") as result:
            for state, info, progress in (
                ("PENDING", None, None),
                ("PROGRESS", {"current": "private", "total": 2}, None),
                (
                    "PROGRESS",
                    {"current": 1, "total": 2, "other": "private"},
                    {"current": 1, "total": 2},
                ),
                ("SUCCESS", {"current": 2, "total": 2}, {"current": 2, "total": 2}),
                ("FAILURE", ValueError("private"), None),
            ):
                with self.subTest(state=state):
                    result.return_value.state = state
                    result.return_value.info = info
                    response = self.client.get(f"/bulk_copy/bulk_delete/status/{task_id}/")
                    self.assertEqual(response.status_code, 200)
                    self.assertIn("no-store", response["Cache-Control"])
                    self.assertEqual(
                        response.json(),
                        {"taskstatus": state, "taskid": task_id, "taskprogress": progress},
                    )
                    result.assert_called_with(task_id)

    def test_does_not_queue_a_delete_if_ownership_cannot_be_registered(self):
        self.client.force_login(self.specifyuser)
        with (
            patch.object(RedisString, "set", side_effect=RedisError("private")),
            patch.object(bulk_delete_task, "apply_async") as enqueue,
        ):
            response = self.client.post(
                "/bulk_copy/bulk_delete/CollectionObject/",
                {"ids": [self.collectionobjects[0].id]},
                content_type="application/json",
            )
        enqueue.assert_not_called()
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(b"private", response.content)

    def test_failed_dispatch_removes_the_status_entry(self):
        self.client.force_login(self.specifyuser)
        with patch.object(
            bulk_delete_task, "apply_async", side_effect=OperationalError("private")
        ) as enqueue:
            response = self.client.post(
                "/bulk_copy/bulk_delete/CollectionObject/",
                {"ids": [self.collectionobjects[0].id]},
                content_type="application/json",
            )
        self.assert_status_denied(enqueue.call_args.kwargs["task_id"])
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(b"private", response.content)

    def test_temporary_ownership_lookup_error_does_not_expose_status(self):
        task_id, _ = self.queue_delete()
        with patch.object(RedisString, "get", side_effect=RedisError("private")):
            self.assert_status_denied(task_id, 503)

    def test_owner_can_retry_after_a_temporary_celery_error(self):
        task_id, _ = self.queue_delete()
        url = f"/bulk_copy/bulk_delete/status/{task_id}/"
        with patch.object(bulk_delete_task, "AsyncResult") as result:
            result.side_effect = [RedisError("private"), Mock(state="SUCCESS", info=None)]
            response = self.client.get(url)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn(b"private", response.content)
            self.assertEqual(self.client.get(url).json()["taskstatus"], "SUCCESS")

    def make_record_set(self, *members, **overrides):
        fields = {
            "collectionmemberid": self.collection.id,
            "dbtableid": Collectionobject.specify_model.tableId,
            "name": "Bulk delete",
            "type": 0,
            "specifyuser": self.specifyuser,
        }
        fields.update(overrides)
        record_set = Recordset.objects.create(**fields)
        for member in members:
            record_set.recordsetitems.create(recordid=member.pk)
        return record_set

    def queue_record_set(self, record_set):
        preview = self.check_blockers(record_set_id=record_set.pk).json()
        self.assertFalse(preview["blocked"])
        return self.queue_delete(
            record_set_id=record_set.pk, target_digest=preview["target_digest"],
            related_digest=preview.get("related_digest"),
        )

    def test_record_set_delete_counts_and_audits_distinct_members_and_keeps_the_set(self):
        first, second, outside = self.collectionobjects[:3]
        record_set = self.make_record_set(first, second, first)
        other = self.make_record_set(first, outside, name="Overlapping set")
        preview = self.check_blockers(record_set_id=record_set.pk).json()
        self.assertEqual(preview["count"], 2)
        self.assert_deleted()

        _, args = self.queue_delete(
            record_set_id=record_set.pk, target_digest=preview["target_digest"]
        )
        bulk_delete_task(*args)

        self.assert_deleted(first, second)
        record_set.refresh_from_db()
        self.assertFalse(record_set.recordsetitems.exists())
        self.assertEqual(other.recordsetitems.get().recordid, outside.pk)
        audits = Spauditlog.objects.filter(
            action=auditcodes.REMOVE,
            createdbyagent=self.agent,
            tablenum=Collectionobject.specify_model.tableId,
        )
        self.assertCountEqual(audits.values_list("recordid", flat=True), [first.pk, second.pk])
        message = Message.objects.filter(user=self.specifyuser).latest("id")
        self.assertEqual(json.loads(message.content)["count"], 2)

    def test_record_set_worker_rejects_replaced_members_with_the_same_count(self):
        first, replacement = self.collectionobjects[:2]
        record_set = self.make_record_set(first)
        _, args = self.queue_record_set(record_set)
        record_set.recordsetitems.update(recordid=replacement.pk)

        with self.assertRaisesRegex(ValueError, "changed"):
            bulk_delete_task(*args)
        self.assert_deleted()
        self.assertEqual(record_set.recordsetitems.get().recordid, replacement.pk)

    def test_record_set_rechecks_removed_related_records_and_accepts_a_fresh_preview(self):
        obj = self.collectionobjects[0]
        record_set = self.make_record_set(obj)
        related = Otheridentifier.objects.create(
            collectionobject=obj, collectionmemberid=self.collection.id, identifier="old"
        )
        _, args = self.queue_record_set(record_set)
        related.delete()

        with self.assertRaisesRegex(ValueError, "Related records changed"):
            bulk_delete_task(*args)
        self.assert_deleted()
        self.assertEqual(record_set.recordsetitems.get().recordid, obj.pk)

        _, refreshed = self.queue_record_set(record_set)
        bulk_delete_task(*refreshed)
        self.assert_deleted(obj)

    def test_new_record_set_blocker_rolls_back_records_and_memberships(self):
        first, protected = self.collectionobjects[:2]
        record_set = self.make_record_set(first, protected)
        _, args = self.queue_record_set(record_set)
        self.protect_with_project(protected)
        preview = self.check_blockers(record_set_id=record_set.pk).json()
        self.assertTrue(preview["blocked"])
        self.assertIn("Project", preview["tables"])

        with self.assertRaises(ProtectedError):
            bulk_delete_task(*args)
        self.assert_deleted()
        self.assertCountEqual(
            record_set.recordsetitems.values_list("recordid", flat=True), [first.pk, protected.pk]
        )

    @patch.object(delete_unused_attachment_file, "delay")
    @patch("specifyweb.backend.attachment_gw.views.delete_attachment_file")
    def test_record_set_rollback_preserves_attachment_files(self, delete_file, enqueue):
        first, protected = self.collectionobjects[:2]
        attachment = Attachment.objects.create(origfilename="keep.jpg", attachmentlocation="keep.jpg")
        link = Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id, ordinal=0, attachment=attachment, collectionobject=first
        )
        _, args = self.queue_record_set(self.make_record_set(first, protected))
        self.protect_with_project(protected)

        with self.captureOnCommitCallbacks(execute=True):
            with self.assertRaises(ProtectedError):
                bulk_delete_task(*args)

        self.assert_deleted()
        link.refresh_from_db()
        self.assertEqual(link.attachment, attachment)
        enqueue.assert_not_called()
        delete_file.assert_not_called()

    @patch.object(delete_unused_attachment_file, "delay")
    @patch("specifyweb.backend.attachment_gw.views.delete_attachment_file")
    def test_bulk_delete_keeps_a_file_used_by_another_attachment(self, delete_file, enqueue):
        obj = self.collectionobjects[0]
        attachment = Attachment.objects.create(attachmentlocation="shared.jpg")
        Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.pk, ordinal=0, attachment=attachment, collectionobject=obj
        )
        Attachment.objects.create(attachmentlocation="shared.jpg")

        preview = self.check_blockers(ids=[obj.pk]).json()
        with self.captureOnCommitCallbacks(execute=True):
            self.run_delete(ids=[obj.pk], related_digest=preview["related_digest"])

        self.assertFalse(Attachment.objects.filter(pk=attachment.pk).exists())
        enqueue.assert_called_once_with("shared.jpg", self.collection._state.db)
        delete_unused_attachment_file.run(*enqueue.call_args.args)
        delete_file.assert_not_called()

    @override_settings(WEB_ATTACHMENT_URL="https://assets.invalid")
    @patch.object(attachment_gateway, "server_urls", {"delete": "https://assets.invalid/delete"})
    @patch.object(delete_unused_attachment_file, "delay")
    @patch.object(attachment_gateway, "delete_attachment_file")
    def test_bulk_delete_queues_each_file_only_after_commit(self, delete_file, enqueue):
        first, second = self.collectionobjects[:2]
        for obj, location in ((first, "reused.jpg"), (second, "unused.jpg")):
            attachment = Attachment.objects.create(attachmentlocation=location)
            Collectionobjectattachment.objects.create(
                collectionmemberid=self.collection.pk, ordinal=0, attachment=attachment, collectionobject=obj
            )

        ids = [first.pk, second.pk]
        preview = self.check_blockers(ids=ids).json()
        with self.captureOnCommitCallbacks(execute=True):
            self.run_delete(ids=ids, related_digest=preview["related_digest"])
            delete_file.assert_not_called()
            enqueue.assert_not_called()

        self.assert_deleted(first, second)
        delete_file.assert_not_called()
        using = self.collection._state.db
        self.assertCountEqual(
            enqueue.call_args_list, [call("reused.jpg", using), call("unused.jpg", using)]
        )

        # Another attachment can claim a file before the worker runs.
        Attachment.objects.create(attachmentlocation="reused.jpg")
        for job in enqueue.call_args_list:
            delete_unused_attachment_file.run(*job.args)
        delete_file.assert_called_once_with("unused.jpg", timeout=settings.WEB_ATTACHMENT_TIMEOUT)

    @override_settings(WEB_ATTACHMENT_URL="https://assets.invalid")
    @patch.object(attachment_gateway, "server_urls", {"delete": "https://assets.invalid/delete"})
    @patch.object(attachment_gateway, "server_time_delta", 0)
    @patch.object(attachment_gateway, "generate_token", return_value="test")
    @patch.object(attachment_gateway.requests, "post")
    def test_bulk_cleanup_retries_gateway_failures_but_accepts_missing_files(self, post, _token):
        post.side_effect = [
            Mock(status_code=500, text="Offline", headers={}),
            AssetConnectionError("Offline"),
            Mock(status_code=404, headers={}),
        ]
        args = ("retry.jpg", self.collection._state.db)
        # Run the queued task and its retries in-process, without a live broker.
        result = delete_unused_attachment_file.apply(args=args, throw=False)
        self.assertTrue(result.successful(), result.result)
        self.assertEqual(post.call_count, 3)
        self.assertEqual(post.call_args.kwargs["timeout"], settings.WEB_ATTACHMENT_TIMEOUT)

    @patch.object(attachment_gateway, "server_urls", None)
    @patch.object(attachment_gateway, "retry_initialization", return_value=False)
    @patch.object(attachment_gateway, "delete_attachment_file")
    def test_bulk_cleanup_skips_disabled_asset_server_without_retrying(self, delete_file, initialize):
        using = self.collection._state.db
        for url in (None, ""):
            with self.subTest(url=url), self.settings(WEB_ATTACHMENT_URL=url):
                with self.assertLogs(delete_unused_attachment_file.__module__, level="WARNING") as logs:
                    delete_unused_attachment_file.run("disabled.jpg", using)
                self.assertEqual(len(logs.output), 1)
                self.assertIn("disabled.jpg", logs.output[0])
                self.assertIn(using, logs.output[0])
                initialize.assert_not_called()
                delete_file.assert_not_called()

    @override_settings(WEB_ATTACHMENT_URL="https://assets.invalid")
    @patch.object(attachment_gateway, "server_urls", None)
    @patch.object(attachment_gateway, "retry_initialization", side_effect=[False, True])
    @patch.object(attachment_gateway, "delete_attachment_file")
    def test_bulk_cleanup_retries_when_the_gateway_is_offline(self, delete_file, initialize):
        args = ("offline.jpg", self.collection._state.db)
        result = delete_unused_attachment_file.apply(args=args, throw=False)
        self.assertTrue(result.successful(), result.result)
        self.assertEqual(initialize.call_count, 2)
        delete_file.assert_called_once_with("offline.jpg", timeout=settings.WEB_ATTACHMENT_TIMEOUT)

    @patch.object(delete_unused_attachment_file, "delay", side_effect=OperationalError("Offline"))
    def test_bulk_cleanup_logs_the_file_if_the_queue_is_unavailable(self, enqueue):
        obj = self.collectionobjects[0]
        attachment = Attachment.objects.create(attachmentlocation="unpublished.jpg")
        Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.pk, ordinal=0, attachment=attachment, collectionobject=obj
        )
        using = self.collection._state.db
        preview = self.check_blockers(ids=[obj.pk]).json()
        with self.assertLogs(delete_unused_attachment_file.__module__, level="ERROR") as logs:
            with self.captureOnCommitCallbacks(execute=True):
                self.run_delete(ids=[obj.pk], related_digest=preview["related_digest"])
        self.assert_deleted(obj)
        enqueue.assert_called_once_with("unpublished.jpg", using)
        self.assertIn("unpublished.jpg", logs.output[0])
        self.assertIn(using, logs.output[0])

    def test_empty_or_changed_record_set_is_not_queued(self):
        first, second = self.collectionobjects[:2]
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            for members in ((), (first,)):
                with self.subTest(count=len(members)):
                    record_set = self.make_record_set(*members)
                    preview = self.check_blockers(record_set_id=record_set.pk).json()
                    self.assertEqual(preview["count"], len(members))
                    if members:
                        record_set.recordsetitems.update(recordid=second.pk)
                    response = self.client.post(
                        "/bulk_copy/bulk_delete/CollectionObject/",
                        {"record_set_id": record_set.pk, "target_digest": preview["target_digest"]},
                        content_type="application/json",
                    )
                    self.assertEqual(response.status_code, 409)
        enqueue.assert_not_called()
        self.assert_deleted()

    def test_record_set_preview_checks_owner_collection_table_and_set_type(self):
        other = Specifyuser.objects.create(
            name="other-owner", isloggedin=False, isloggedinreport=False
        )
        for fields in (
            {"specifyuser": other},
            {"collectionmemberid": self.collection.pk + 1},
            {"dbtableid": Agent.specify_model.tableId},
            {"type": 1},
        ):
            with self.subTest(fields=fields):
                record_set = self.make_record_set(self.collectionobjects[0], **fields)
                self.assertEqual(self.check_blockers(record_set_id=record_set.pk).status_code, 404)

    def test_record_set_cannot_delete_itself(self):
        record_set = self.make_record_set(dbtableid=Recordset.specify_model.tableId)
        record_set.recordsetitems.create(recordid=record_set.pk)
        response = self.check_blockers("RecordSet", record_set_id=record_set.pk)
        self.assertEqual(response.status_code, 404)

    def test_record_set_worker_rechecks_scope_after_queueing(self):
        record_set = self.make_record_set(self.collectionobjects[0])
        _, args = self.queue_record_set(record_set)
        Recordset.objects.filter(pk=record_set.pk).update(collectionmemberid=self.collection.pk + 1)
        with self.assertRaises(Http404):
            bulk_delete_task(*args)
        self.assert_deleted()

    def test_record_set_requests_reject_invalid_ids_mixed_targets_and_unconfirmed_jobs(self):
        record_set = self.make_record_set(self.collectionobjects[0])
        url = "/bulk_copy/bulk_delete/CollectionObject/"
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            for body in (
                {"record_set_id": True},
                {"record_set_id": 0},
                {"record_set_id": record_set.pk, "ids": [self.collectionobjects[1].pk]},
                {"record_set_id": record_set.pk, "query": get_simple_query(self.specifyuser)},
            ):
                with self.subTest(body=body):
                    self.assertEqual(self.check_blockers(**body).status_code, 400)
                    response = self.client.post(url, body, content_type="application/json")
                    self.assertEqual(response.status_code, 400)
            response = self.client.post(
                url, {"record_set_id": record_set.pk}, content_type="application/json"
            )
            self.assertEqual(response.status_code, 400)
        enqueue.assert_not_called()

    def test_record_set_delete_requires_set_access_without_query_execution(self):
        first, second = self.collectionobjects[:2]
        self.grant_all_except(("/querybuilder/query", "execute"))
        for table in ("recordset", "recordsetitem"):
            for action in ("read", "update"):
                UserPolicy.objects.create(
                    specifyuser=self.specifyuser,
                    collection=self.collection,
                    resource=f"/table/{table}",
                    action=action,
                )
        _, allowed = self.queue_record_set(self.make_record_set(first))
        bulk_delete_task(*allowed)
        self.assert_deleted(first)

        record_set = self.make_record_set(second)
        task_id, args = self.queue_record_set(record_set)
        UserPolicy.objects.filter(
            specifyuser=self.specifyuser, resource="/table/recordsetitem", action="read"
        ).delete()
        self.assertEqual(self.check_blockers(record_set_id=record_set.pk).status_code, 403)
        self.assert_status_denied(task_id, 403)
        with self.assertRaises(NoMatchingRuleException):
            bulk_delete_task(*args)
        self.assert_deleted(first)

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

    def make_other_collection(self):
        return Collection.objects.create(
            collectionname="Other",
            catalognumformatname="test",
            discipline=self.discipline,
            isembeddedcollectingevent=False,
        )

    def move_to_other_collection(self, obj):
        other_collection = self.make_other_collection()
        other_type = Collectionobjecttype.objects.create(
            name="Other", collection=other_collection, taxontreedef=self.taxontreedef
        )
        Collectionobject.objects.filter(pk=obj.pk).update(
            collection=other_collection,
            collectionmemberid=other_collection.id,
            collectionobjecttype=other_type,
        )
        obj.refresh_from_db()

    def test_mixed_collection_selection_rolls_back_the_entire_delete(self):
        first, outside = self.collectionobjects[:2]
        self.move_to_other_collection(outside)

        with self.assertRaises(Http404):
            self.run_delete(ids=[first.id, outside.id])

        self.assert_deleted()
        message = Message.objects.filter(user=self.specifyuser).latest("id")
        self.assertEqual(json.loads(message.content)["type"], "bulk-delete-failed")

    def test_project_blocker_rolls_back_prior_deletes_and_audit_entries(self):
        first, protected = self.collectionobjects[:2]
        # Introduce the blocker after the worker's final check and first delete.
        progress = Mock(side_effect=lambda *_: self.protect_with_project(protected))
        audits = Spauditlog.objects.filter(
            tablenum=Collectionobject.specify_model.tableId,
            recordid__in=[first.id, protected.id],
        )
        before = audits.count()

        with self.assertRaises(ProtectedError):
            do_bulk_delete(
                self.collection,
                self.agent,
                "CollectionObject",
                [first.id, protected.id],
                progress=progress,
            )

        progress.assert_called_once_with(1, 2)
        self.assert_deleted()
        self.assertFalse(Project.objects.filter(projectname="Protected specimen").exists())
        self.assertEqual(audits.count(), before)

    def check_blockers(self, table="CollectionObject", **data):
        self.client.force_login(self.specifyuser)
        return self.client.post(
            f"/bulk_copy/bulk_delete/blockers/{table}/",
            data,
            content_type="application/json",
        )

    def protect_with_project(self, obj):
        project = Project.objects.create(
            projectname="Protected specimen", collectionmemberid=self.collection.id
        )
        project.collectionobjects.add(obj)
        return project

    def test_blocker_check_respects_the_selection_without_queueing(self):
        first, protected = self.collectionobjects[:2]
        project = self.protect_with_project(protected)
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            clear = self.check_blockers(ids=[first.id])
            blocked = self.check_blockers(ids=[first.id, protected.id])

        enqueue.assert_not_called()
        self.assertEqual(clear.status_code, 200)
        self.assertEqual(clear.json(), {"count": 1, "blocked": False, "tables": []})
        self.assertEqual(blocked.status_code, 200)
        self.assertEqual(
            blocked.json(), {"count": 2, "blocked": True, "tables": ["Project"]}
        )
        self.assert_deleted()
        self.assertEqual(project.collectionobjects.get(), protected)

    def test_agent_preview_blocks_a_linked_user_and_keeps_other_blockers(self):
        user = Specifyuser.objects.create(name="linked", isloggedin=False, isloggedinreport=False)
        linked = Agent.objects.create(
            agenttype=0, division=self.division, lastname="Linked", specifyuser=user
        )
        creator = Agent.objects.create(agenttype=0, division=self.division, lastname="Creator")
        Collectionobject.objects.filter(pk=self.collectionobjects[0].pk).update(createdbyagent=creator)

        self.assertEqual(self.check_blockers("Agent", ids=[linked.pk]).json(), {
            "count": 1, "blocked": True, "tables": ["Specifyuser"],
        })
        self.assertEqual(self.check_blockers("Agent", ids=[creator.pk, linked.pk]).json(), {
            "count": 2, "blocked": True, "tables": ["Collectionobject", "Specifyuser"],
        })

    def test_agent_linked_after_preview_stops_the_batch_before_deletion(self):
        first, second = [
            Agent.objects.create(agenttype=0, division=self.division, lastname=name)
            for name in ("First", "Second")
        ]
        ids = [first.pk, second.pk]
        self.assertFalse(self.check_blockers("Agent", ids=ids).json()["blocked"])
        user = Specifyuser.objects.create(name="linked", isloggedin=False, isloggedinreport=False)
        Agent.objects.filter(pk=second.pk).update(specifyuser=user)

        progress = Mock()
        with self.assertRaises(ProtectedError):
            do_bulk_delete(self.collection, self.agent, "Agent", ids, progress=progress)
        progress.assert_not_called()
        self.assertEqual(Agent.objects.filter(pk__in=ids).count(), 2)

    def test_agent_preview_loads_one_audit_row_per_blocking_field(self):
        agent = Agent.objects.create(agenttype=0, division=self.division, lastname="Creator")
        Spauditlog.objects.bulk_create([
            Spauditlog(
                action=auditcodes.INSERT, tablenum=Collectionobject.specify_model.tableId,
                recordid=obj.pk, createdbyagent=agent, modifiedbyagent=agent,
            )
            for obj in self.collectionobjects
        ])
        with patch.object(Spauditlog, "from_db", wraps=Spauditlog.from_db) as load:
            response = self.check_blockers("Agent", ids=[agent.pk])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"count": 1, "blocked": True, "tables": ["Spauditlog"]})
        self.assertEqual(load.call_count, 2)  # CreatedByAgent and ModifiedByAgent

    def test_agent_preview_still_reports_each_blocking_table(self):
        agent = Agent.objects.create(agenttype=0, division=self.division, lastname="Creator")
        Collectionobject.objects.filter(pk=self.collectionobjects[0].pk).update(createdbyagent=agent)
        Otheridentifier.objects.create(
            collectionobject=self.collectionobjects[1], collectionmemberid=self.collection.id,
            identifier="other", createdbyagent=agent,
        )

        response = self.check_blockers("Agent", ids=[agent.pk])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["tables"], ["Collectionobject", "Otheridentifier"])

    def test_agent_preview_skips_known_tables_but_finds_later_blockers(self):
        first, last = [
            Agent.objects.create(agenttype=0, division=self.division, lastname=name)
            for name in ("First", "Last")
        ]
        for obj, agent in zip(self.collectionobjects, (first, last)):
            Collectionobject.objects.filter(pk=obj.pk).update(createdbyagent=agent)
        Otheridentifier.objects.create(
            collectionobject=self.collectionobjects[1], collectionmemberid=self.collection.id,
            identifier="last", createdbyagent=last,
        )

        with (
            patch("specifyweb.backend.bulk_copy.bulk_delete_task.batched", return_value=[(first.pk,), (last.pk,)]),
            patch.object(Collectionobject, "from_db", wraps=Collectionobject.from_db) as load,
        ):
            response = self.check_blockers("Agent", ids=[first.pk, last.pk])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "count": 2, "blocked": True, "tables": ["Collectionobject", "Otheridentifier"],
        })
        self.assertEqual(load.call_count, 1)
        self.assertEqual(self.check_blockers("Agent", ids=[first.pk]).json()["tables"], ["Collectionobject"])

    def test_blocked_preview_still_checks_the_scope_of_later_batches(self):
        first, outside = self.collectionobjects[:2]
        self.protect_with_project(first)
        self.move_to_other_collection(outside)
        with patch("specifyweb.backend.bulk_copy.bulk_delete_task.batched", return_value=[(first.pk,), (outside.pk,)]):
            response = self.check_blockers(ids=[first.pk, outside.pk])
        self.assertEqual(response.status_code, 404)

    def test_blocker_check_uses_the_query_filter(self):
        first, protected = self.collectionobjects[:2]
        self.protect_with_project(protected)
        query = get_simple_query(self.specifyuser)
        for obj, blocked in [(first, False), (protected, True)]:
            with self.subTest(record=obj.id):
                query["fields"][0].update(operstart=1, startvalue=obj.catalognumber)
                response = self.check_blockers(ids=[], query=query)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["count"], 1)
                self.assertEqual(response.json()["blocked"], blocked)
        self.assert_deleted()

    def test_blocker_check_rejects_an_out_of_collection_id(self):
        first, outside = self.collectionobjects[:2]
        self.move_to_other_collection(outside)
        response = self.check_blockers(ids=[first.id, outside.id])
        self.assertEqual(response.status_code, 404)
        self.assert_deleted()

    def test_blocker_check_requires_bulk_delete_permission(self):
        self.grant_all_except(("/record/bulk_delete", "delete"))
        response = self.check_blockers(ids=[self.collectionobjects[0].id])
        self.assertEqual(response.status_code, 403)

    def test_blocker_check_hides_unreadable_project_details(self):
        obj = self.collectionobjects[0]
        self.protect_with_project(obj)
        self.grant_all_except(("/table/project", "read"))
        response = self.check_blockers(ids=[obj.id])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"count": 1, "blocked": True, "tables": []})

    def test_invalid_targets_never_reach_the_queue(self):
        self.client.force_login(self.specifyuser)
        first = self.collectionobjects[0].id
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            for body in (
                "{", "[1]", {}, {"ids": []}, {"ids": None}, {"ids": str(first)},
                {"ids": [True]}, {"ids": [0]}, {"ids": [first + 0.5]},
                {"ids": [first, first]},
                {"ids": [first], "query": get_simple_query(self.specifyuser)},
            ):
                for path in ("blockers/", ""):
                    with self.subTest(body=body, path=path):
                        response = self.client.post(
                            f"/bulk_copy/bulk_delete/{path}CollectionObject/",
                            body,
                            content_type="application/json",
                        )
                        self.assertEqual(response.status_code, 400)
        enqueue.assert_not_called()
        self.assert_deleted()

    def test_worker_rejects_invalid_selections_before_deleting(self):
        first = self.collectionobjects[0].id
        with patch("specifyweb.backend.bulk_copy.bulk_delete_task.delete_resource") as delete:
            for ids in ([True], [first + 0.5], [first, first], str(first)):
                with self.subTest(ids=ids), self.assertRaises(ValueError):
                    self.run_delete(ids=ids)
        delete.assert_not_called()

    def test_blocker_check_rejects_an_invalid_target(self):
        query = get_simple_query(self.specifyuser)
        query["recordsetid"] = -1
        self.assertEqual(self.check_blockers(ids=[], query=query).status_code, 400)

    def test_blocker_check_respects_query_ownership(self):
        other = Specifyuser.objects.create(
            name="query-owner", isloggedin=False, isloggedinreport=False
        )
        query = Spquery.objects.create(
            name="Other query", specifyuser=other, contextname="Agent", contexttableid=5
        )
        field = Spqueryfield.objects.create(
            query=query, fieldname="lastName", stringid="5.agent.lastName",
            tablelist="5", operstart=8, position=0, sorttype=0, startvalue="",
        )
        for obj in [query, field]:
            with self.subTest(table=obj.specify_model.name):
                response = self.check_blockers(obj.specify_model.name, ids=[obj.id])
                self.assertEqual(response.status_code, 403)

    def test_current_collection_is_protected_before_any_record_is_deleted(self):
        table = Collection.specify_model.tableId
        field = QueryFieldSpec.from_path(["Collection", "collectionName"])
        query = get_simple_query(self.specifyuser)
        query.update(contextname="Collection", contexttableid=table)
        query["fields"][0].update(
            field.to_spquery_attrs(), operstart=1, startvalue=self.collection.collectionname
        )
        current = self.collection.pk
        record_set = self.make_record_set(self.collection, dbtableid=table)
        digest = query_target_digest(self.collection, Collection, [current], record_set.pk)
        for data in (
            {"ids": [current + 1, current]},
            {"query": query},
            {"record_set_id": record_set.pk, "target_digest": digest},
        ):
            with self.subTest(data=data), patch.object(bulk_delete_task, "apply_async") as enqueue:
                self.assertEqual(self.check_blockers("Collection", **data).status_code, 403)
                response = self.client.post(
                    "/bulk_copy/bulk_delete/Collection/", data, content_type="application/json"
                )
                self.assertEqual(response.status_code, 403)
                enqueue.assert_not_called()
                with patch("specifyweb.backend.bulk_copy.bulk_delete_task.delete_resource") as delete:
                    with self.assertRaises(PermissionDenied):
                        bulk_delete_task(
                            current, self.specifyuser.pk, self.agent.pk, "Collection",
                            data.get("ids", []), data.get("query"),
                            data.get("target_digest"), data.get("record_set_id"),
                        )
                    delete.assert_not_called()
        self.assertTrue(Collection.objects.filter(pk=current).exists())

    def test_blocker_check_guards_a_discipline_with_collections(self):
        response = self.check_blockers("Discipline", ids=[self.discipline.id])
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["blocked"])
        self.assertIn("Collection", response.json()["tables"])

    def make_empty_discipline(self):
        return Discipline.objects.create(
            name="Empty discipline", division=self.division, datatype=self.datatype,
            geographytreedef=self.geographytreedef,
            geologictimeperiodtreedef=self.geologictimeperiodtreedef,
        )

    def test_discipline_preview_finds_locality_and_preserves_setup(self):
        discipline = self.make_empty_discipline()
        Locality.objects.create(discipline=discipline, localityname="Protected", srclatlongunit=0)
        schema = Spexportschema.objects.create(discipline=discipline)

        response = self.check_blockers("Discipline", ids=[discipline.pk])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"count": 1, "blocked": True, "tables": ["Locality"]})
        self.assertTrue(Spexportschema.objects.filter(pk=schema.pk).exists())
        with self.assertRaises(ProtectedError):
            do_bulk_delete(self.collection, self.agent, "Discipline", [discipline.pk])
        self.assertTrue(Discipline.objects.filter(pk=discipline.pk).exists())

    def test_discipline_preview_reports_guards_and_other_blockers_in_one_batch(self):
        discipline = self.make_empty_discipline()
        Locality.objects.create(discipline=discipline, localityname="Protected", srclatlongunit=0)

        response = self.check_blockers("Discipline", ids=[self.discipline.pk, discipline.pk])

        self.assertEqual(response.json(), {
            "count": 2, "blocked": True, "tables": ["Collection", "Locality"],
        })

    def test_discipline_preview_counts_setup_and_rolls_back_tree_detachment(self):
        discipline = self.make_empty_discipline()
        tree = Taxontreedef.objects.create(name="Owned tree", discipline=discipline)
        schema = Spexportschema.objects.create(discipline=discipline)
        item = Spexportschemaitem.objects.create(spexportschema=schema)

        response = self.check_blockers("Discipline", ids=[discipline.pk])

        self.assertEqual(response.status_code, 200)
        preview = response.json()
        digest = preview.pop("related_digest")
        self.assertEqual(preview, {
            "count": 1, "blocked": False, "tables": [],
            "related": {"SpExportSchema": 1, "SpExportSchemaItem": 1},
        })
        tree.refresh_from_db()
        self.assertEqual(tree.discipline_id, discipline.pk)
        self.assertTrue(Spexportschema.objects.filter(pk=schema.pk).exists())
        self.assertTrue(Spexportschemaitem.objects.filter(pk=item.pk, spexportschema=schema).exists())

        do_bulk_delete(self.collection, self.agent, "Discipline", [discipline.pk], related_digest=digest)
        tree.refresh_from_db()
        self.assertIsNone(tree.discipline_id)
        self.assertFalse(Spexportschema.objects.filter(pk=schema.pk).exists())
        self.assertFalse(Spexportschemaitem.objects.filter(pk=item.pk).exists())

    def test_worker_rejects_first_related_record_added_after_preview(self):
        first, second = self.collectionobjects[:2]
        ids = [first.pk, second.pk]
        preview = self.check_blockers(ids=ids).json()
        self.assertNotIn("related", preview)
        _, args = self.queue_delete(ids=ids)
        added = Otheridentifier.objects.create(
            collectionobject=second, collectionmemberid=self.collection.id, identifier="new"
        )

        with self.assertRaisesRegex(ValueError, "Related records changed"):
            bulk_delete_task(*args)
        self.assert_deleted()
        added.refresh_from_db()

    def test_worker_rejects_a_new_citation_on_a_previewed_determination(self):
        obj = self.collectionobjects[0]
        determination = Determination.objects.create(collectionobject=obj, iscurrent=True)
        preview = self.check_blockers(ids=[obj.pk]).json()
        self.assertEqual(preview["related"], {"Determination": 1})
        _, args = self.queue_delete(ids=[obj.pk], related_digest=preview["related_digest"])
        reference = Referencework.objects.create(
            institution=self.institution, referenceworktype=0, title="New reference"
        )
        citation = determination.determinationcitations.create(
            collectionmemberid=self.collection.pk, referencework=reference
        )

        with self.assertRaisesRegex(ValueError, "Related records changed"):
            bulk_delete_task(*args)
        self.assert_deleted()
        determination.refresh_from_db()
        citation.refresh_from_db()

    def test_worker_rejects_replaced_related_record_with_the_same_count(self):
        obj = self.collectionobjects[0]
        query = get_simple_query(self.specifyuser)
        query["fields"][0].update(operstart=1, startvalue=obj.catalognumber)
        original = Otheridentifier.objects.create(
            collectionobject=obj, collectionmemberid=self.collection.id, identifier="old"
        )
        preview = self.check_blockers(query=query).json()
        self.assertEqual(preview["related"], {"OtherIdentifier": 1})
        original.delete()
        replacement = Otheridentifier.objects.create(
            collectionobject=obj, collectionmemberid=self.collection.id, identifier="new"
        )
        _, args = self.queue_delete(
            query=query, target_digest=preview["target_digest"], related_digest=preview["related_digest"]
        )

        with self.assertRaisesRegex(ValueError, "Related records changed"):
            bulk_delete_task(*args)
        self.assert_deleted()
        replacement.refresh_from_db()

    def test_preview_counts_only_related_records_of_selected_objects(self):
        first, second, other = self.collectionobjects[:3]
        for obj in (first, second, other):
            Otheridentifier.objects.create(
                collectionobject=obj, collectionmemberid=self.collection.id, identifier=str(obj.id)
            )
        ids = [first.id, second.id]
        preview = self.check_blockers(ids=ids).json()
        self.assertEqual(preview["related"], {"OtherIdentifier": 2})
        self.assertEqual(preview["count"], 2)
        self.assertEqual(Otheridentifier.objects.count(), 3)
        self.assert_deleted()

        self.run_delete(ids=ids, related_digest=preview["related_digest"])
        self.assert_deleted(first, second)
        self.assertEqual(Otheridentifier.objects.get().collectionobject_id, other.id)

    @patch.object(delete_unused_attachment_file, "delay")
    @patch("specifyweb.backend.attachment_gw.views.delete_attachment_file")
    def test_preview_excludes_attachments_retained_by_a_dataset(self, delete_file, enqueue):
        obj = self.collectionobjects[0]
        dataset = Spdataset.objects.create(
            collection=self.collection, specifyuser=self.specifyuser, name="Shared", columns=[], data=[]
        )
        shared = Attachment.objects.create(origfilename="shared.jpg", attachmentlocation="shared.jpg")
        local = Attachment.objects.create(origfilename="local.jpg", attachmentlocation="local.jpg")
        Spdatasetattachment.objects.create(
            collectionmemberid=self.collection.id, ordinal=0, attachment=shared, spdataset=dataset
        )
        for ordinal, attachment in enumerate([shared, local]):
            Collectionobjectattachment.objects.create(
                collectionmemberid=self.collection.id, ordinal=ordinal,
                attachment=attachment, collectionobject=obj,
            )
        preview = self.check_blockers(ids=[obj.pk]).json()
        delete_file.assert_not_called()
        self.assertEqual(preview["related"], {"CollectionObjectAttachment": 2, "Attachment": 1})
        dataset_preview = self.check_blockers("SpDataSet", ids=[dataset.pk]).json()
        self.assertNotIn("Attachment", dataset_preview["related"])

        with self.captureOnCommitCallbacks(execute=True):
            self.run_delete(ids=[obj.pk], related_digest=preview["related_digest"])
            enqueue.assert_not_called()
        delete_file.assert_not_called()
        enqueue.assert_called_once_with(local.attachmentlocation, self.collection._state.db)
        self.assertFalse(Attachment.objects.filter(pk=local.pk).exists())
        self.assertTrue(Attachment.objects.filter(pk=shared.pk).exists())
        dataset_preview = self.check_blockers("SpDataSet", ids=[dataset.pk]).json()
        self.assertEqual(dataset_preview["related"]["Attachment"], 1)

    @patch("specifyweb.backend.attachment_gw.views.delete_attachment_file")
    def test_preview_checks_blockers_on_the_attachment_itself(self, delete_file):
        obj = self.collectionobjects[0]
        attachment = Attachment.objects.create(origfilename="tagged.jpg", attachmentlocation="tagged.jpg")
        Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id, ordinal=0, attachment=attachment, collectionobject=obj
        )
        Attachmenttag.objects.create(attachment=attachment, tag="keep")
        preview = self.check_blockers(ids=[obj.pk]).json()
        with self.assertRaises(ProtectedError):
            self.run_delete(ids=[obj.pk])
        self.assert_deleted()
        delete_file.assert_not_called()
        self.assertEqual(preview, {"count": 1, "blocked": True, "tables": ["Attachmenttag"]})

    def test_preview_includes_dependent_to_one_records(self):
        obj = self.collectionobjects[0]
        attribute = Collectionobjectattribute.objects.create(collectionmemberid=self.collection.id)
        Collectionobject.objects.filter(pk=obj.id).update(collectionobjectattribute=attribute)
        preview = self.check_blockers(ids=[obj.id]).json()
        self.assertFalse(preview["blocked"])
        self.assertEqual(preview["related"], {"CollectionObjectAttribute": 1})
        self.assertTrue(Collectionobjectattribute.objects.filter(pk=attribute.id).exists())

        self.run_delete(ids=[obj.id], related_digest=preview["related_digest"])
        self.assertFalse(Collectionobjectattribute.objects.filter(pk=attribute.id).exists())

    def test_preview_hides_unreadable_related_tables_and_counts(self):
        obj = self.collectionobjects[0]
        Otheridentifier.objects.create(
            collectionobject=obj, collectionmemberid=self.collection.id, identifier="private"
        )
        self.grant_all_except(None)
        preview = self.check_blockers(ids=[obj.id]).json()
        digest = preview.pop("related_digest")
        self.assertEqual(preview, {"count": 1, "blocked": False, "tables": [], "has_hidden_related": True})
        Otheridentifier.objects.create(
            collectionobject=obj, collectionmemberid=self.collection.id, identifier="another"
        )
        with self.assertRaisesRegex(ValueError, "Related records changed"):
            self.run_delete(ids=[obj.id], related_digest=digest)
        self.assert_deleted()

    def test_preview_blocks_a_shared_attribute_even_if_both_parents_are_selected(self):
        ids = [obj.pk for obj in self.collectionobjects[:2]]
        attribute = Collectionobjectattribute.objects.create(collectionmemberid=self.collection.id)
        Collectionobject.objects.filter(pk__in=ids).update(collectionobjectattribute=attribute)
        for selection in (ids[:1], ids):
            with self.subTest(ids=selection):
                self.assertEqual(
                    self.check_blockers(ids=selection).json(),
                    {"count": len(selection), "blocked": True, "tables": ["Collectionobject"]},
                )
                with self.assertRaises(ProtectedError):
                    self.run_delete(ids=selection)
                self.assert_deleted()

    def test_preview_checks_delete_permission_for_explicit_dependents(self):
        obj = self.collectionobjects[0]
        attribute = Collectionobjectattribute.objects.create(collectionmemberid=self.collection.id)
        Collectionobject.objects.filter(pk=obj.id).update(collectionobjectattribute=attribute)
        self.grant_all_except(None)
        self.assertEqual(
            self.check_blockers(ids=[obj.id]).json(),
            {"count": 1, "blocked": True, "tables": []},
        )
        with self.assertRaises(NoMatchingRuleException):
            self.run_delete(ids=[obj.id])
        self.assert_deleted()

    def test_preview_checks_delete_permission_for_a_reverse_one_to_one_group_join(self):
        types = Picklist.objects.create(
            name=SYSTEM_COGTYPES_PICKLIST, issystem=True, type=0, readonly=True, collection=self.collection
        )
        Picklistitem.objects.create(picklist=types, title="Discrete", value="Discrete")
        group_type = Collectionobjectgrouptype.objects.create(
            name="Slide", type="Discrete", collection=self.collection
        )
        parent, child, unlinked = [
            Collectionobjectgroup.objects.create(collection=self.collection, cogtype=group_type)
            for _ in range(3)
        ]
        link = Collectionobjectgroupjoin.objects.create(parentcog=parent, childcog=child)
        self.grant_all_except(None)
        for table, action in (
            ("collectionobjectgroup", "read"),
            ("collectionobjectgroup", "delete"),
            ("collectionobjectgroupjoin", "read"),
        ):
            UserPolicy.objects.create(
                specifyuser=self.specifyuser, collection=self.collection,
                resource=f"/table/{table}", action=action,
            )
        table = "CollectionObjectGroup"
        self.assertFalse(self.check_blockers(table, ids=[unlinked.pk]).json()["blocked"])
        self.assertEqual(
            self.check_blockers(table, ids=[child.pk, unlinked.pk]).json(),
            {"count": 2, "blocked": True, "tables": ["CollectionObjectGroupJoin"]},
        )
        with self.assertRaises(NoMatchingRuleException):
            do_bulk_delete(self.collection, self.agent, table, [child.pk])
        link.refresh_from_db()

        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource="/table/collectionobjectgroupjoin", action="delete",
        )
        preview = self.check_blockers(table, ids=[child.pk]).json()
        self.assertFalse(preview["blocked"])
        self.assertEqual(preview["related"], {"CollectionObjectGroupJoin": 1})
        do_bulk_delete(self.collection, self.agent, table, [child.pk], related_digest=preview["related_digest"])
        self.assertFalse(Collectionobjectgroupjoin.objects.filter(pk=link.pk).exists())
        self.assertTrue(Collectionobjectgroup.objects.filter(pk=parent.pk).exists())

    def test_blocked_batch_does_not_predict_deletions(self):
        first, protected = self.collectionobjects[:2]
        Otheridentifier.objects.create(
            collectionobject=first, collectionmemberid=self.collection.id, identifier="retained"
        )
        self.protect_with_project(protected)
        self.assertEqual(
            self.check_blockers(ids=[first.id, protected.id]).json(),
            {"count": 2, "blocked": True, "tables": ["Project"]},
        )

    def run_query_for_bulk_delete(self, query, limit=40):
        self.client.force_login(self.specifyuser)
        return self.client.post(
            "/stored_query/ephemeral/",
            {**query, "limit": limit, "includetargetdigest": True},
            content_type="application/json",
        ).json()

    def test_blocker_check_counts_one_object_with_two_result_rows(self):
        obj = self.collectionobjects[0]
        for value in ("A", "B"):
            Otheridentifier.objects.create(
                collectionobject=obj,
                collectionmemberid=self.collection.id,
                identifier=value,
            )
        query = get_simple_query(self.specifyuser)
        field = QueryFieldSpec.from_path(
            ["CollectionObject", "otherIdentifiers", "identifier"]
        )
        query["fields"][0].update(field.to_spquery_attrs(), operstart=10, startvalue="A,B")
        response = self.check_blockers(ids=[], query=query)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["row_count"], 2)
        self.assertEqual(response.json()["count"], 1)
        self.assertEqual(response.json()["related"], {"OtherIdentifier": 2})
        self.assertFalse(response.json()["blocked"])
        for limit in (1, 40):
            page = self.run_query_for_bulk_delete(query, limit)
            self.assertEqual(page["target_digest"], response.json()["target_digest"])

        bulk_delete_task(
            self.collection.id,
            self.specifyuser.id,
            self.agent.id,
            "CollectionObject",
            [],
            query,
            response.json()["target_digest"],
            related_digest=response.json()["related_digest"],
        )
        self.assert_deleted(obj)
        self.assertFalse(Otheridentifier.objects.filter(collectionobject=obj).exists())

    def test_query_snapshot_detects_a_replaced_match_before_bulk_delete(self):
        first, second, third, replacement = self.collectionobjects[:4]
        query = get_simple_query(self.specifyuser)
        query["fields"][0].update(
            operstart=10, startvalue=",".join(obj.catalognumber for obj in (first, second, third))
        )

        original = self.run_query_for_bulk_delete(query)
        page = self.run_query_for_bulk_delete(query, limit=1)
        self.assertEqual(len(original["results"]), 3)
        self.assertEqual(len(page["results"]), 1)
        self.assertEqual(original["target_digest"], page["target_digest"])
        check = self.check_blockers(query=query).json()
        self.assertEqual(original["target_digest"], check["target_digest"])

        Collectionobject.objects.filter(pk=third.pk).update(catalognumber="changed")
        Collectionobject.objects.filter(pk=replacement.pk).update(catalognumber=third.catalognumber)
        check = self.check_blockers(query=query).json()
        self.assertEqual(check["row_count"], 3)
        self.assertNotEqual(check["target_digest"], original["target_digest"])
        rerun = self.run_query_for_bulk_delete(query)
        self.assertEqual(check["target_digest"], rerun["target_digest"])
        self.assert_deleted()

    def test_worker_rejects_different_matches_with_the_same_count(self):
        first, replacement = self.collectionobjects[:2]
        query = get_simple_query(self.specifyuser)
        query["fields"][0].update(operstart=1, startvalue=first.catalognumber)
        preview = self.check_blockers(ids=[], query=query).json()
        with patch.object(bulk_delete_task, "apply_async") as enqueue:
            enqueue.return_value.id = "task"
            response = self.client.post(
                "/bulk_copy/bulk_delete/CollectionObject/",
                {"ids": [], "query": query, "target_digest": preview["target_digest"]},
                content_type="application/json",
            )
        self.assertEqual(response.status_code, 200)
        Collectionobject.objects.filter(pk=first.id).update(catalognumber="changed")
        Collectionobject.objects.filter(pk=replacement.id).update(
            catalognumber=first.catalognumber
        )

        with self.assertRaisesRegex(ValueError, "changed"):
            bulk_delete_task(*enqueue.call_args.args[0])

        self.assert_deleted()

    def make_taxon_branch(self):
        branch = []
        rank = None
        for index, name in enumerate(("Parent", "Child", "Grandchild"), start=1):
            rank = Taxontreedefitem.objects.create(
                treedef=self.taxontreedef, name=name, rankid=index, parent=rank
            )
            branch.append(Taxon.objects.create(
                name=name, definition=self.taxontreedef, definitionitem=rank,
                rankid=index, parent=branch[-1] if branch else None,
            ))
        return [node.pk for node in branch]

    def assert_taxon_batch(self, branch, **body):
        check = self.check_blockers("Taxon", **body)
        self.assertEqual(check.status_code, 200)
        preview = check.json()
        self.assertFalse(preview["blocked"])
        self.assertEqual(preview["count"], 2)
        self.assertEqual(preview["related"], {"Taxon": 1})
        bulk_delete_task(
            self.collection.id, self.specifyuser.id, self.agent.id, "Taxon",
            body.get("ids", []), body.get("query"), preview.get("target_digest"),
            body.get("record_set_id"), preview["related_digest"],
        )
        self.assertFalse(Taxon.objects.filter(pk__in=branch).exists())
        audits = Spauditlog.objects.filter(
            action=auditcodes.REMOVE, tablenum=Taxon.specify_model.tableId, recordid__in=branch
        )
        self.assertCountEqual(audits.values_list("recordid", flat=True), branch)
        message = json.loads(Message.objects.filter(user=self.specifyuser).latest("id").content)
        self.assertEqual(message["count"], 2)

    def test_selected_taxon_parent_and_child_are_deleted_once(self):
        branch = self.make_taxon_branch()
        self.assert_taxon_batch(branch, ids=branch[:2])

    def test_whole_query_can_delete_overlapping_taxa(self):
        branch = self.make_taxon_branch()
        query = get_simple_query(self.specifyuser)
        query.update(contextname="Taxon", contexttableid=Taxon.specify_model.tableId)
        query["fields"][0].update(
            QueryFieldSpec.from_path(["Taxon", "name"]).to_spquery_attrs(),
            operstart=10, startvalue="Parent,Child",
        )
        self.assert_taxon_batch(branch, query=query)

    def test_record_set_can_delete_overlapping_taxa(self):
        branch = self.make_taxon_branch()
        record_set = self.make_record_set(dbtableid=Taxon.specify_model.tableId)
        for pk in branch[:2]:
            record_set.recordsetitems.create(recordid=pk)
        self.assert_taxon_batch(branch, record_set_id=record_set.pk)
        self.assertFalse(record_set.recordsetitems.exists())

    def test_missing_taxon_aborts_before_deleting_a_parent(self):
        branch = self.make_taxon_branch()
        progress = Mock()
        with self.assertRaises(Http404):
            do_bulk_delete(
                self.collection, self.agent, "Taxon", [branch[0], max(branch) + 1],
                progress=progress,
            )
        progress.assert_not_called()
        self.assertEqual(Taxon.objects.filter(pk__in=branch).count(), 3)

    def make_container(self, parent=None, *, collection=None, name=None):
        return Container.objects.create(
            collectionmemberid=(collection or self.collection).pk, parent=parent, name=name
        )

    def test_container_delete_ignores_unselected_parent_in_another_collection(self):
        parent = self.make_container(collection=self.make_other_collection())
        first = self.make_container(parent)
        second = self.make_container(parent)
        ids = [first.pk, second.pk]

        preview = self.check_blockers("Container", ids=ids)
        self.assertEqual(preview.status_code, 200)
        self.assertFalse(preview.json()["blocked"])
        _, args = self.queue_delete("Container", ids=ids)
        bulk_delete_task(*args)
        self.assertFalse(Container.objects.filter(pk__in=ids).exists())
        self.assertTrue(Container.objects.filter(pk=parent.pk).exists())

    def test_container_delete_rejects_an_explicit_out_of_collection_target(self):
        outside = self.make_container(collection=self.make_other_collection())
        child = self.make_container(outside)
        for pk in (outside.pk, child.pk + 1):
            ids = [child.pk, pk]
            with self.subTest(pk=pk), patch.object(bulk_delete_task, "apply_async") as enqueue:
                self.assertEqual(self.check_blockers("Container", ids=ids).status_code, 404)
                response = self.client.post(
                    "/bulk_copy/bulk_delete/Container/", {"ids": ids}, content_type="application/json"
                )
                self.assertEqual(response.status_code, 404)
                enqueue.assert_not_called()
                with self.assertRaises(Http404):
                    do_bulk_delete(self.collection, self.agent, "Container", ids)
        self.assertEqual(Container.objects.filter(pk__in=[outside.pk, child.pk]).count(), 2)

    def test_container_delete_rechecks_descendants_after_queueing(self):
        first = self.make_container()
        parent = self.make_container()
        child = self.make_container(parent)
        ids = [first.pk, parent.pk]
        preview = self.check_blockers("Container", ids=ids).json()
        self.assertEqual(preview["related"], {"Container": 1})
        _, args = self.queue_delete("Container", ids=ids, related_digest=preview["related_digest"])

        outside = self.make_container(child, collection=self.make_other_collection())
        with self.assertRaises(PermissionDenied):
            bulk_delete_task(*args)
        records = [*ids, child.pk, outside.pk]
        self.assertEqual(Container.objects.filter(pk__in=records).count(), len(records))
        self.assertFalse(Spauditlog.objects.filter(
            action=auditcodes.REMOVE, tablenum=Container.specify_model.tableId,
            recordid__in=records,
        ).exists())

    def test_container_delete_denies_cross_collection_cascades_for_all_targets(self):
        parent = self.make_container(name="Top")
        outside = self.make_container(parent, collection=self.make_other_collection())
        table = Container.specify_model.tableId
        query = get_simple_query(self.specifyuser)
        query.update(contextname="Container", contexttableid=table)
        query["fields"][0].update(
            QueryFieldSpec.from_path(["Container", "name"]).to_spquery_attrs(),
            operstart=1, startvalue=parent.name,
        )
        record_set = self.make_record_set(parent, dbtableid=table)
        digest = query_target_digest(self.collection, Container, [parent.pk], record_set.pk)
        for data in (
            {"ids": [parent.pk]},
            {"query": query},
            {"record_set_id": record_set.pk, "target_digest": digest},
        ):
            with self.subTest(data=data), patch.object(bulk_delete_task, "apply_async") as enqueue:
                self.assertEqual(self.check_blockers("Container", **data).status_code, 403)
                response = self.client.post(
                    "/bulk_copy/bulk_delete/Container/", data, content_type="application/json"
                )
                self.assertEqual(response.status_code, 403)
                enqueue.assert_not_called()
                with self.assertRaises(PermissionDenied):
                    do_bulk_delete(
                        self.collection, self.agent, "Container", data.get("ids", []),
                        data.get("query"), target_digest=data.get("target_digest"),
                        record_set_id=data.get("record_set_id"),
                    )
        self.assertEqual(Container.objects.filter(pk__in=[parent.pk, outside.pk]).count(), 2)

    def test_circular_container_links_block_bulk_delete(self):
        parent = self.make_container()
        child = self.make_container(parent)
        Container.objects.filter(pk=parent.pk).update(parent=child)
        ids = [parent.pk]
        with self.assertRaises(PermissionDenied):
            do_bulk_delete(self.collection, self.agent, "Container", ids)
        self.assertEqual(self.check_blockers("Container", ids=ids).status_code, 403)
        self.assertEqual(Container.objects.filter(pk__in=[parent.pk, child.pk]).count(), 2)

    def test_container_ancestors_cascade_across_unselected_containers(self):
        parent = self.make_container()
        child = self.make_container(parent)
        grandchild = self.make_container(child)
        other = self.make_container()
        targets = [parent.pk, grandchild.pk]
        preview = self.check_blockers("Container", ids=targets)
        self.assertEqual(preview.status_code, 200)
        self.assertFalse(preview.json()["blocked"])
        self.assertEqual(preview.json()["related"], {"Container": 1})
        self.assertEqual(
            do_bulk_delete(
                self.collection, self.agent, "Container", targets, related_digest=preview.json()["related_digest"]
            ), 2
        )
        self.assertFalse(Container.objects.filter(pk__in=[*targets, child.pk]).exists())
        self.assertTrue(Container.objects.filter(pk=other.pk).exists())
        audits = Spauditlog.objects.filter(
            action=auditcodes.REMOVE, tablenum=Container.specify_model.tableId,
            recordid__in=[*targets, child.pk, other.pk],
        )
        self.assertCountEqual(audits.values_list("recordid", flat=True), [*targets, child.pk])
        child_audit = audits.get(recordid=child.pk)
        self.assertEqual(child_audit.parentrecordid, parent.pk)
        self.assertEqual(child_audit.createdbyagent_id, self.agent.pk)

    def test_blocked_container_rolls_back_descendants_and_audits(self):
        parent = self.make_container()
        child = self.make_container(parent)
        grandchild = self.make_container(child)
        ids = [parent.pk, child.pk, grandchild.pk]
        preview = self.check_blockers("Container", ids=ids[:2]).json()
        progress = Mock(side_effect=lambda *_: Collectionobject.objects.filter(
            pk=self.collectionobjects[0].pk
        ).update(container=parent))
        with self.assertRaises(ProtectedError):
            do_bulk_delete(
                self.collection, self.agent, "Container", ids[:2], progress=progress,
                related_digest=preview["related_digest"],
            )
        progress.assert_called_once_with(1, 2)
        self.assertEqual(Container.objects.filter(pk__in=ids).count(), 3)
        self.assertFalse(Spauditlog.objects.filter(
            action=auditcodes.REMOVE, tablenum=Container.specify_model.tableId, recordid__in=ids
        ).exists())

    def test_taxon_in_a_collection_object_type_tree_is_in_scope(self):
        rank = Taxontreedefitem.objects.create(
            treedef=self.taxontreedef, name="Species", rankid=1
        )
        taxon = Taxon.objects.create(
            name="Species A", definition=self.taxontreedef, definitionitem=rank, rankid=1
        )
        self.assertIsNone(self.taxontreedef.discipline_id)
        self.assertEqual(self.collectionobjecttype.taxontreedef_id, self.taxontreedef.id)

        bulk_delete_task(
            self.collection.id, self.specifyuser.id, self.agent.id, "Taxon", [taxon.id]
        )

        self.assertFalse(Taxon.objects.filter(pk=taxon.pk).exists())

    def make_synonym_query(self, first, second, outside):
        rank = Taxontreedefitem.objects.create(
            treedef=self.taxontreedef, name="Species", rankid=1
        )
        taxon_fields = dict(definition=self.taxontreedef, definitionitem=rank, rankid=1)
        accepted = Taxon.objects.create(name="Accepted", **taxon_fields)
        synonym = Taxon.objects.create(
            name="Synonym", acceptedtaxon=accepted, **taxon_fields
        )
        for obj, taxon in ((first, accepted), (second, synonym), (outside, synonym)):
            Determination.objects.create(
                collectionobject=obj, taxon=taxon, preferredtaxon=accepted, iscurrent=True
            )
        query = get_simple_query(self.specifyuser)
        query["searchsynonymy"] = True
        name = QueryFieldSpec.from_path(
            ["CollectionObject", "determinations", "taxon", "name"]
        )
        query["fields"][0].update(
            name.to_spquery_attrs(), operstart=1, startvalue=accepted.name
        )
        return query

    def assert_synonym_matches(self, query, *expected):
        results = self.run_query_for_bulk_delete(query)
        page = self.run_query_for_bulk_delete(query, limit=1)
        count = self.run_query_for_bulk_delete({**query, "countonly": True})
        preview = self.check_blockers(query=query).json()
        self.assertCountEqual(
            [row[0] for row in results["results"]], [obj.pk for obj in expected]
        )
        self.assertEqual(count["count"], len(expected))
        self.assertFalse(preview["blocked"])
        self.assertEqual(preview["row_count"], count["count"])
        self.assertEqual(preview["target_digest"], results["target_digest"])
        self.assertEqual(preview["target_digest"], page["target_digest"])
        return preview

    def test_search_synonyms_stays_in_the_requesting_collection(self):
        first, second, outside = self.collectionobjects[:3]
        self.move_to_other_collection(outside)
        query = self.make_synonym_query(first, second, outside)

        preview = self.assert_synonym_matches(query, first, second)
        self.run_delete(query, related_digest=preview["related_digest"])

        self.assert_deleted(first, second)

    def test_search_synonyms_stays_in_the_requested_record_set(self):
        first, second, outside = self.collectionobjects[:3]
        query = self.make_synonym_query(first, second, outside)
        query["recordsetid"] = self.make_record_set(first, second).pk
        self.make_record_set(first, outside, name="Overlapping set")

        preview = self.assert_synonym_matches(query, first, second)
        self.run_delete(query, related_digest=preview["related_digest"])

        self.assert_deleted(first, second)

    def test_missing_query_keys_and_invalid_fields_stop_before_execution(self):
        self.client.force_login(self.specifyuser)
        query = get_simple_query(self.specifyuser)
        field = query["fields"][0]

        def with_field(**changes):
            return {**query, "fields": [{**field, **changes}]}

        invalid_queries = [
            {"fields": [field]},
            {"contexttableid": query["contexttableid"]},
            {**query, "contexttableid": True},
            {**query, "collectionid": True},
            {**query, "recordsetid": -1},
            {**query, "searchsynonymy": "false"},
            {**query, "selection": {"mode": "include", "ids": [False]}},
            {**query, "fields": None},
            {**query, "fields": []},
            {**query, "fields": [{}]},
            {**query, "fields": [None]},
            with_field(stringid="invalid"),
            with_field(operstart=-1),
            with_field(sorttype=3),
            with_field(stringid="1,5-noSuchJoin.agent.firstName"),
            with_field(isnot="false"),
            with_field(stringid="1.collectionobject.catalogedDate", startvalue=None),
            {**query, "fields": [{k: v for k, v in field.items() if k != "startvalue"}]},
            with_field(operstart=1, startvalue=["ABC"]),
            with_field(isrelfld="false", operstart=1, startvalue="ABC"),
            with_field(isrelfld=True, operstart=1, startvalue="ABC"),
            with_field(stringid="1.collectionobject.noSuchField", operstart=1, startvalue="ABC"),
            with_field(stringid="1,5-createdByAgent.agent.noSuchField", operstart=1, startvalue="ABC"),
            with_field(stringid="1,5-createdByAgent.agent.noSuchField"),
            with_field(stringid="1,5-createdByAgent.agent.noSuchField", isrelfld=True),
        ]
        with (
            patch.object(bulk_delete_task, "apply_async") as enqueue,
            patch.object(query_models, "session_context") as session,
        ):
            for invalid in invalid_queries:
                with self.subTest(query=invalid):
                    self.assertEqual(self.check_blockers(query=invalid).status_code, 400)
                    response = self.client.post(
                        "/bulk_copy/bulk_delete/CollectionObject/",
                        {"query": invalid},
                        content_type="application/json",
                    )
                    self.assertEqual(response.status_code, 400)
                    with self.assertRaises(ValueError):
                        self.run_delete(invalid)
        enqueue.assert_not_called()
        session.assert_not_called()
        self.assert_deleted()

    def test_formatted_root_can_display_filtered_query_results(self):
        query = get_simple_query(self.specifyuser)
        field = query["fields"][0]
        query["fields"].append(
            {**field, "stringid": "1.collectionobject.", "fieldname": "", "position": 1}
        )
        target = self.collectionobjects[0]
        field.update(operstart=1, startvalue=target.catalognumber)
        self.run_delete(query)
        self.assert_deleted(target)

    def test_formatted_relationship_can_display_filtered_query_results(self):
        query = get_simple_query(self.specifyuser)
        field = query["fields"][0]
        for position, stringid in enumerate((
            "1,5-createdByAgent.agent.createdByAgent",
            "1,5-createdByAgent.agent.agent",
            "1,5-createdByAgent.agent.",
            "1,10,2.locality.locality",
        ), start=1):
            query["fields"].append({
                **field,
                "stringid": stringid,
                "fieldname": stringid.split(".")[-1],
                "isrelfld": True,
                "position": position,
            })
        target = self.collectionobjects[0]
        field.update(operstart=1, startvalue=target.catalognumber)
        self.run_delete(query)
        self.assert_deleted(target)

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

    def test_only_completed_deletes_report_a_numeric_count(self):
        first, second, third = self.collectionobjects[:3]
        record_set = self.make_record_set(second)
        query = get_simple_query(self.specifyuser)
        query["fields"][0].update(operstart=1, startvalue=third.catalognumber)
        for body in ({"ids": [first.id]}, {"record_set_id": record_set.id}, {"query": query}):
            with self.subTest(target=body):
                preview = self.check_blockers(**body).json()
                _, args = self.queue_delete(**body, target_digest=preview.get("target_digest"))
                bulk_delete_task(*args)
                success, started = [
                    json.loads(message.content)
                    for message in Message.objects.filter(user=self.specifyuser).order_by("-id")[:2]
                ]
                self.assertEqual(started["type"], "bulk-delete-started")
                self.assertNotIn("count", started)
                self.assertEqual(success["type"], "bulk-delete-succeeded")
                self.assertIs(type(success["count"]), int)
                self.assertEqual(success["count"], 1)
        self.assert_deleted(first, second, third)

    def test_committed_delete_still_notifies_when_final_status_write_fails(self):
        target = self.collectionobjects[0]
        bulk_delete_task.push_request(id="delete-task", called_directly=False)
        self.addCleanup(bulk_delete_task.pop_request)
        with patch.object(
            bulk_delete_task, "update_state", side_effect=[None, RedisError("Offline")]
        ) as update, self.assertLogs("specifyweb.backend.bulk_copy.bulk_delete_task", level="WARNING"):
            bulk_delete_task.run(
                self.collection.id, self.specifyuser.id, self.agent.id, "CollectionObject", [target.id]
            )

        self.assert_deleted(target)
        self.assertEqual(
            [call.kwargs["state"] for call in update.call_args_list], ["PROGRESS", "SUCCESS"]
        )
        messages = [
            json.loads(message.content)
            for message in Message.objects.filter(user=self.specifyuser).order_by("id")
        ]
        self.assertEqual(
            [m["type"] for m in messages], ["bulk-delete-started", "bulk-delete-succeeded"]
        )
        self.assertEqual(messages[-1]["taskid"], "delete-task")
        self.assertEqual(messages[-1]["count"], 1)

    def test_success_message_counts_the_records_resolved_by_the_query(self):
        self.run_delete(get_simple_query(self.specifyuser))

        message = Message.objects.filter(user=self.specifyuser).latest("id")
        content = json.loads(message.content)
        self.assertEqual(content["type"], "bulk-delete-succeeded")
        self.assertEqual(content["count"], len(self.collectionobjects))
