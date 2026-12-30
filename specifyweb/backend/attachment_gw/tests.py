import io
import json
import zipfile
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import Mock, patch

from django.db import IntegrityError, connections, transaction
from django.db.models.signals import pre_save
from django.test import Client, SimpleTestCase, override_settings
from django.utils import timezone
from redis.exceptions import RedisError
from requests import Timeout

from specifyweb.backend.attachment_gw import tasks, views
from specifyweb.backend.attachment_gw.models import PendingAttachmentDeletion, Spattachmentdataset
from specifyweb.backend.businessrules.exceptions import BusinessRuleException
from specifyweb.specify import models
from specifyweb.specify.tests.test_api import ApiTests, ApiTransactionTests


@override_settings(WEB_ATTACHMENT_COLLECTION="test", WEB_ATTACHMENT_TIMEOUT=3)
class TestAttachmentFileDeletion(SimpleTestCase):
    @patch.object(views, "server_urls", None)
    @patch.object(views, "retry_initialization", return_value=False)
    @patch.object(views.requests, "post")
    def test_delete_retries_initialization_when_the_gateway_is_offline(self, post, initialize):
        with self.assertRaises(views.AttachmentError):
            views.delete_attachment_file("retry.jpg")
        initialize.assert_called_once_with()
        post.assert_not_called()

    @patch.object(views, "server_urls", {"delete": "https://assets.invalid/delete"})
    @patch.object(views, "server_time_delta", 0)
    @patch.object(views, "generate_token", return_value="test")
    @patch.object(views.requests, "post")
    def test_delete_has_a_timeout_and_accepts_an_already_missing_file(self, post, _token):
        post.return_value = Mock(status_code=404, headers={})
        views.delete_attachment_file("gone.jpg")
        self.assertEqual(post.call_args.kwargs["timeout"], 3)

    @patch.object(tasks.delete_pending_files, "apply_async")
    def test_worker_keeps_scheduling_cleanup_after_a_broker_failure(self, enqueue):
        worker = Mock()
        tasks.schedule_attachment_cleanup(worker)
        interval, sweep = worker.timer.call_repeatedly.call_args.args
        enqueue.side_effect = [RedisError("Offline"), None]
        with self.assertLogs(tasks.logger, level="ERROR"):
            sweep()
        sweep()
        self.assertEqual(enqueue.call_count, 2)
        enqueue.assert_called_with(args=("default", None), expires=interval, retry=False)


class TestPendingAttachmentDeletion(ApiTests):
    @override_settings(WEB_ATTACHMENT_COLLECTION="test")
    @patch.object(views, "server_urls", {"delete": "https://assets.invalid/delete"})
    @patch.object(views, "server_time_delta", 0)
    @patch.object(views, "generate_token", return_value="test")
    @patch.object(views.requests, "post")
    def test_retries_gateway_errors_until_the_file_is_gone(self, post, _token):
        entry = PendingAttachmentDeletion.objects.create(location="retry.jpg")
        post.side_effect = [
            Timeout("Asset server timed out"),
            Mock(status_code=500, headers={}, text="Failed"),
            Mock(status_code=404, headers={}),
        ]
        for attempts in (1, 2):
            with self.assertLogs(tasks.logger, level="WARNING"):
                tasks.delete_pending_files.run()
            entry.refresh_from_db()
            self.assertGreater(entry.next_attempt, timezone.now())
            tasks.delete_pending_files.run()
            self.assertEqual(post.call_count, attempts)
            PendingAttachmentDeletion.objects.filter(pk=entry.pk).update(next_attempt=timezone.now())
        tasks.delete_pending_files.run()
        self.assertFalse(PendingAttachmentDeletion.objects.exists())
        self.assertEqual(post.call_count, 3)

    @patch.object(views, "delete_attachment_file")
    def test_a_queued_batch_only_processes_its_own_pending_files_once(self, delete_file):
        other = PendingAttachmentDeletion.objects.create(location="other.jpg")
        target = PendingAttachmentDeletion.objects.create(location="target.jpg")

        tasks.delete_pending_files.run(ids=[target.pk])
        tasks.delete_pending_files.run(ids=[target.pk])

        delete_file.assert_called_once_with("target.jpg")
        self.assertEqual(PendingAttachmentDeletion.objects.get().pk, other.pk)

    @patch.object(views, "delete_attachment_file")
    def test_recovery_keeps_a_file_used_by_another_attachment(self, delete_file):
        attachment = models.Attachment.objects.create(
            origfilename="shared.jpg", attachmentlocation="shared.jpg"
        )
        PendingAttachmentDeletion.objects.create(location="shared.jpg")
        PendingAttachmentDeletion.objects.create(location="unused.jpg")
        attachment.title = "Updated"
        attachment.save()
        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("unused.jpg")
        self.assertFalse(PendingAttachmentDeletion.objects.exists())
        self.assertTrue(models.Attachment.objects.filter(pk=attachment.pk).exists())

    @patch.object(views, "delete_attachment_file")
    def test_rechecks_references_after_an_earlier_request(self, delete_file):
        for location in ("first.jpg", "restored.jpg"):
            models.Attachment.objects.create(attachmentlocation=location).delete()

        def restore_during_cleanup(location):
            if location == "first.jpg":
                models.Attachment.objects.create(
                    origfilename="restored.jpg", attachmentlocation="restored.jpg"
                )

        delete_file.side_effect = restore_during_cleanup
        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("first.jpg")
        self.assertTrue(models.Attachment.objects.filter(attachmentlocation="restored.jpg").exists())
        self.assertFalse(PendingAttachmentDeletion.objects.exists())

    @patch.object(views, "delete_attachment_file", side_effect=Timeout())
    def test_a_due_retry_still_blocks_reusing_the_file(self, delete_file):
        models.Attachment.objects.create(attachmentlocation="slow.jpg").delete()
        with self.assertLogs(tasks.logger, level="WARNING"):
            tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("slow.jpg")
        PendingAttachmentDeletion.objects.filter(location="slow.jpg").update(
            next_attempt=timezone.now()
        )

        with self.assertRaises(BusinessRuleException):
            models.Attachment.objects.create(attachmentlocation="slow.jpg")
        self.assertEqual(PendingAttachmentDeletion.objects.get().location, "slow.jpg")

    @patch.object(views, "delete_attachment_file")
    def test_rollback_restores_cleanup_cancelled_by_a_save(self, delete_file):
        models.Attachment.objects.create(attachmentlocation="rollback.jpg").delete()
        with transaction.atomic():
            models.Attachment.objects.create(attachmentlocation="rollback.jpg")
            self.assertFalse(PendingAttachmentDeletion.objects.exists())
            transaction.set_rollback(True)

        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("rollback.jpg")

    def test_a_claimed_request_prevents_partial_cancellation_for_the_same_file(self):
        models.Attachment.objects.create(attachmentlocation="duplicate.jpg").delete()
        PendingAttachmentDeletion.objects.create(
            location="duplicate.jpg", next_attempt=timezone.now() + tasks.RETRY_DELAY
        )
        with self.assertRaises(BusinessRuleException):
            models.Attachment.objects.create(attachmentlocation="duplicate.jpg")

        self.assertEqual(PendingAttachmentDeletion.objects.filter(location="duplicate.jpg").count(), 2)

    @patch.object(views, "delete_attachment_file")
    def test_cannot_switch_an_attachment_to_a_file_being_deleted(self, delete_file):
        attachment = models.Attachment.objects.create(attachmentlocation="original.jpg")
        models.Attachment.objects.create(attachmentlocation="target.jpg").delete()

        def change_location(location):
            attachment.attachmentlocation = location
            with self.assertRaises(BusinessRuleException):
                attachment.save(update_fields=["attachmentlocation"])

        delete_file.side_effect = change_location
        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("target.jpg")
        attachment.refresh_from_db()
        self.assertEqual(attachment.attachmentlocation, "original.jpg")


class TestConcurrentAttachmentDeletion(ApiTransactionTests):
    @staticmethod
    def delete_in_worker(attachment_id):
        try:
            with patch.object(tasks.delete_pending_files, "apply_async"):
                models.Attachment.objects.get(pk=attachment_id).delete()
            tasks.delete_pending_files.run()
        finally:
            connections.close_all()

    @patch.object(views, "delete_attachment_file")
    def test_cleanup_claimed_between_validation_and_insert_aborts_the_save(self, delete_file):
        original = models.Attachment.objects.create(attachmentlocation="late.jpg")
        deleting, finish = Event(), Event()

        def hold_request(location):
            deleting.set()
            self.assertTrue(finish.wait(timeout=5))

        delete_file.side_effect = hold_request
        jobs = []

        def after_validation(**kwargs):
            jobs.append(executor.submit(self.delete_in_worker, original.pk))
            self.assertTrue(deleting.wait(timeout=5))

        with ThreadPoolExecutor(max_workers=1) as executor:
            pre_save.connect(after_validation, sender=models.Attachment)
            try:
                with self.assertRaises(BusinessRuleException):
                    models.Attachment.objects.create(attachmentlocation="late.jpg")
            finally:
                pre_save.disconnect(after_validation, sender=models.Attachment)
                finish.set()
            jobs[0].result(timeout=5)
        delete_file.assert_called_once_with("late.jpg")
        self.assertFalse(models.Attachment.objects.filter(attachmentlocation="late.jpg").exists())

    def test_failed_standalone_insert_restores_pending_cleanup(self):
        existing = models.Attachment.objects.create(attachmentlocation="existing.jpg")
        with patch.object(tasks.delete_pending_files, "apply_async"):
            models.Attachment.objects.create(attachmentlocation="pending.jpg").delete()

        with self.assertRaises(IntegrityError):
            models.Attachment.objects.create(pk=existing.pk, attachmentlocation="pending.jpg")
        self.assertEqual(PendingAttachmentDeletion.objects.get().location, "pending.jpg")

    @patch.object(views, "delete_attachment_file")
    def test_cleanup_retries_when_a_new_reference_is_not_yet_committed(self, delete_file):
        original = models.Attachment.objects.create(attachmentlocation="shared.jpg")

        with ThreadPoolExecutor(max_workers=1) as executor, transaction.atomic():
            models.Attachment.objects.create(attachmentlocation="shared.jpg")
            executor.submit(self.delete_in_worker, original.pk).result(timeout=5)

        delete_file.assert_not_called()
        pending = PendingAttachmentDeletion.objects.get(location="shared.jpg")
        self.assertGreater(pending.next_attempt, timezone.now())
        PendingAttachmentDeletion.objects.filter(pk=pending.pk).update(next_attempt=timezone.now())
        tasks.delete_pending_files.run()
        delete_file.assert_not_called()
        self.assertFalse(PendingAttachmentDeletion.objects.exists())

    @patch.object(views, "delete_attachment_file")
    def test_another_connection_cannot_reattach_the_file_during_deletion(self, delete_file):
        with patch.object(tasks.delete_pending_files, "apply_async"):
            models.Attachment.objects.create(attachmentlocation="in-use.jpg").delete()

        def reattach(location):
            try:
                with transaction.atomic():
                    models.Attachment.objects.create(attachmentlocation=location)
            finally:
                connections.close_all()

        def during_delete(location):
            with ThreadPoolExecutor(max_workers=1) as executor:
                with self.assertRaises(BusinessRuleException):
                    executor.submit(reattach, location).result(timeout=5)

        delete_file.side_effect = during_delete
        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("in-use.jpg")
        self.assertFalse(models.Attachment.objects.filter(attachmentlocation="in-use.jpg").exists())
        self.assertFalse(PendingAttachmentDeletion.objects.exists())


class TestAttachmentDataset(ApiTests):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.specifyuser)

    def test_create_attachment_dataset(self):
        response = self.client.post(
            "/attachment_gw/dataset/",
            {
                "name": "Batch upload test",
                "rows": [],
                "uploadplan": {
                    "staticPathKey": "collectionObjectCatalogNumber"
                },
                "matchingmode": None,
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201, response.content.decode())

        dataset = Spattachmentdataset.objects.get(id=response.json()["id"])
        self.assertEqual(dataset.name, "Batch upload test")
        self.assertEqual(dataset.collection, self.collection)
        self.assertEqual(dataset.specifyuser, self.specifyuser)
        self.assertEqual(dataset.createdbyagent, self.agent)
        self.assertEqual(dataset.uploaderstatus, "main")
        self.assertEqual(dataset.data, [])
        self.assertEqual(
            json.loads(dataset.uploadplan),
            {"staticPathKey": "collectionObjectCatalogNumber"},
        )

    def test_rename_attachment_dataset(self):
        dataset = Spattachmentdataset.objects.create(
            specifyuser=self.specifyuser,
            collection=self.collection,
            name="Original name",
            data=[],
            uploaderstatus="main",
            uploadplan=json.dumps(
                {"staticPathKey": "collectionObjectCatalogNumber"}
            ),
            createdbyagent=self.agent,
            modifiedbyagent=self.agent,
        )

        response = self.client.put(
            f"/attachment_gw/dataset/{dataset.id}/",
            {
                "name": "Renamed dataset",
                "rows": [],
                "uploadplan": {
                    "staticPathKey": "collectionObjectCatalogNumber"
                },
                "uploaderstatus": "main",
                "matchingmode": None,
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 204, response.content.decode())

        dataset.refresh_from_db()
        self.assertEqual(dataset.name, "Renamed dataset")
        self.assertEqual(dataset.collection, self.collection)
        self.assertEqual(dataset.specifyuser, self.specifyuser)
        self.assertEqual(dataset.createdbyagent, self.agent)

    def test_attachment_dataset_metadata(self):
        dataset = Spattachmentdataset.objects.create(
            specifyuser=self.specifyuser,
            collection=self.collection,
            name="Metadata dataset",
            remarks="Dataset remarks",
            importedfilename="files.csv",
            data=[{"name": "row-1"}],
            uploaderstatus="main",
            uploadplan=json.dumps(
                {"staticPathKey": "collectionObjectCatalogNumber"}
            ),
            matchingmode="mappingFile",
            createdbyagent=self.agent,
            modifiedbyagent=self.agent,
        )

        response = self.client.get(f"/attachment_gw/dataset/{dataset.id}/")

        self.assertEqual(response.status_code, 200, response.content.decode())
        data = response.json()
        self.assertEqual(data["name"], "Metadata dataset")
        self.assertEqual(data["remarks"], "Dataset remarks")
        self.assertEqual(data["importedfilename"], "files.csv")
        self.assertEqual(data["matchingmode"], "mappingFile")
        self.assertEqual(data["uploaderstatus"], "main")
        self.assertEqual(
            data["uploadplan"],
            {"staticPathKey": "collectionObjectCatalogNumber"},
        )
        self.assertEqual(data["rows"], [{"name": "row-1"}])
        self.assertEqual(
            data["createdbyagent"], f"/api/specify/agent/{self.agent.id}/"
        )
        self.assertEqual(
            data["modifiedbyagent"], f"/api/specify/agent/{self.agent.id}/"
        )
        self.assertIsNotNone(data["timestampcreated"])
        self.assertIsNotNone(data["timestampmodified"])


@override_settings(WEB_ATTACHMENT_KEY="test-key")
class TestDownloadAllWithRecordSet(ApiTests):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.specifyuser)

        self.attachment = models.Attachment.objects.create(
            origfilename="photo.jpg",
            attachmentlocation="stored-photo.jpg",
        )
        models.Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id,
            ordinal=0,
            attachment=self.attachment,
            collectionobject=self.collectionobjects[0],
        )

        self.other_attachment = models.Attachment.objects.create(
            origfilename="other.jpg",
            attachmentlocation="stored-other.jpg",
        )
        models.Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id,
            ordinal=0,
            attachment=self.other_attachment,
            collectionobject=self.collectionobjects[1],
        )

        self.recordset = models.Recordset.objects.create(
            collectionmemberid=self.collection.id,
            dbtableid=models.Collectionobject.specify_model.tableId,
            name="Record set with attachment",
            type=0,
            specifyuser=self.specifyuser,
        )
        models.Recordsetitem.objects.create(
            recordset=self.recordset,
            recordid=self.collectionobjects[0].id,
        )

    @patch("specifyweb.backend.attachment_gw.views.requests.Session.get")
    def test_download_all_includes_record_set_attachments(self, get):
        get.return_value.status_code = 200
        get.return_value.iter_content.return_value = [b"image-bytes"]

        with patch(
            "specifyweb.backend.attachment_gw.views.server_urls",
            {"read": "http://asset.test/read"},
        ), patch(
            "specifyweb.backend.attachment_gw.views.server_time_delta", 0
        ):
            response = self.client.post(
                "/attachment_gw/download_all/",
                {
                    "attachmentlocations": [],
                    "origfilenames": [],
                    "recordsetid": self.recordset.id,
                },
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 200)
            content = b"".join(response.streaming_content)

        get.assert_called_once()
        self.assertEqual(
            get.call_args.kwargs["params"]["filename"], "stored-photo.jpg"
        )

        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            self.assertEqual(archive.namelist(), ["photo.jpg"])
            self.assertEqual(archive.read("photo.jpg"), b"image-bytes")
