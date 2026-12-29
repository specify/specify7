import io
import json
import zipfile
from unittest.mock import Mock, patch

from django.test import Client, SimpleTestCase, override_settings
from django.utils import timezone
from redis.exceptions import RedisError
from requests import Timeout

from specifyweb.backend.attachment_gw import tasks, views
from specifyweb.backend.attachment_gw.models import PendingAttachmentDeletion, Spattachmentdataset
from specifyweb.specify import models
from specifyweb.specify.tests.test_api import ApiTests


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
        PendingAttachmentDeletion.objects.create(location="shared.jpg")
        PendingAttachmentDeletion.objects.create(location="unused.jpg")
        attachment = models.Attachment.objects.create(
            origfilename="shared.jpg", attachmentlocation="shared.jpg"
        )
        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("unused.jpg")
        self.assertFalse(PendingAttachmentDeletion.objects.exists())
        self.assertTrue(models.Attachment.objects.filter(pk=attachment.pk).exists())

    @patch.object(views, "delete_attachment_file")
    def test_rechecks_references_after_an_earlier_request(self, delete_file):
        PendingAttachmentDeletion.objects.create(location="first.jpg")
        PendingAttachmentDeletion.objects.create(location="restored.jpg")

        def restore_during_cleanup(location):
            if location == "first.jpg":
                models.Attachment.objects.create(
                    origfilename="restored.jpg", attachmentlocation="restored.jpg"
                )

        delete_file.side_effect = restore_during_cleanup
        tasks.delete_pending_files.run()
        delete_file.assert_called_once_with("first.jpg")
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
