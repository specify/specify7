import io
import json
import zipfile
from unittest.mock import patch

from django.test import Client, override_settings

from specifyweb.backend.attachment_gw.models import Spattachmentdataset
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.specify import models
from specifyweb.specify.utils.scoping import ScopeType
from specifyweb.specify.tests.test_api import ApiTests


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

    def download(self, **data):
        return self.client.post(
            "/attachment_gw/download_all/", data, content_type="application/json"
        )

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_record_set_must_belong_to_user_and_current_collection(self, stream):
        other = models.Specifyuser.objects.create(
            name="another", isloggedin=False, isloggedinreport=False, password="unused",
        )
        sets = models.Recordset.objects.filter(pk=self.recordset.pk)
        sets.update(specifyuser=other)
        self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 403)
        sets.update(specifyuser=self.specifyuser, collectionmemberid=self.collection.pk + 1)
        self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 403)
        stream.assert_not_called()

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_table_read_permissions_are_required(self, stream):
        policies = UserPolicy.objects.filter(specifyuser=self.specifyuser)
        policies.delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource="/system/sp7/collection", action="access",
        )
        for table in ("attachment", "recordset", "collectionobject"):
            with self.subTest(table=table):
                response = self.download(recordsetid=self.recordset.pk)
                self.assertContains(response, f"/table/{table}", status_code=403)
                if table == "attachment":
                    response = self.download(
                        attachmentlocations=[self.attachment.attachmentlocation],
                        origfilenames=["photo.jpg"],
                    )
                    self.assertEqual(response.status_code, 403)
                UserPolicy.objects.create(
                    specifyuser=self.specifyuser, collection=self.collection,
                    resource=f"/table/{table}", action="read",
                )
        stream.assert_not_called()
        self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 200)

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_attachment_scope_applies_to_both_download_modes(self, stream):
        models.Attachment.objects.filter(pk=self.attachment.pk).update(
            scopetype=ScopeType.COLLECTION.value, scopeid=self.collection.pk + 1,
        )
        response = self.download(
            attachmentlocations=[self.attachment.attachmentlocation], origfilenames=["photo.jpg"],
        )
        self.assertEqual(response.status_code, 403)
        stream.assert_not_called()
        self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 403)
        stream.assert_not_called()

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_record_set_respects_parent_record_scope(self, stream):
        models.Collectionobject.objects.filter(pk=self.collectionobjects[0].pk).update(
            collectionmemberid=self.collection.pk + 1,
        )
        self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 403)
        stream.assert_not_called()

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_mixed_visibility_rejects_entire_archive(self, stream):
        models.Recordsetitem.objects.create(
            recordset=self.recordset, recordid=self.collectionobjects[1].pk,
        )
        models.Attachment.objects.filter(pk=self.other_attachment.pk).update(
            scopetype=ScopeType.COLLECTION.value, scopeid=self.collection.pk + 1,
        )
        self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 403)
        stream.assert_not_called()

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_division_scoped_parents_without_collection_objects(self, stream):
        other = models.Division.objects.create(institution=self.institution, name="Other")
        for table, join in (
            (models.Conservdescription, models.Conservdescriptionattachment),
            (models.Treatmentevent, models.Treatmenteventattachment),
        ):
            with self.subTest(table=table):
                parent = table.objects.create(division=self.division)
                join.objects.create(
                    **{table._meta.model_name: parent}, ordinal=0, attachment=self.attachment,
                )
                models.Recordset.objects.filter(pk=self.recordset.pk).update(
                    dbtableid=table.specify_model.tableId,
                )
                self.recordset.recordsetitems.update(recordid=parent.pk)
                self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 200)
                self.assertEqual(stream.call_args.args[0], ["stored-photo.jpg"])
                stream.reset_mock()
                table.objects.filter(pk=parent.pk).update(division=other)
                self.assertEqual(self.download(recordsetid=self.recordset.pk).status_code, 403)
                stream.assert_not_called()

    @patch("specifyweb.backend.attachment_gw.views.stream_attachment_zip")
    def test_visible_explicit_attachments_preserve_order(self, stream):
        locations = [self.other_attachment.attachmentlocation, self.attachment.attachmentlocation]
        names = ["other.jpg", "photo.jpg"]
        response = self.download(attachmentlocations=locations, origfilenames=names)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(stream.call_args.args[:2], (locations, names))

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
