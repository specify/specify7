import json

from django.test import Client

from specifyweb.backend.notifications.models import Message
from specifyweb.backend.permissions.models import UserPolicy
from specifyweb.backend.workbench.models import Spdataset
from specifyweb.specify.models import Agent, Collectionobject, Recordset, Specifyuser, Spauditlogfield
from specifyweb.specify.tests.test_api import ApiTests
from .upload import upload as uploader
from .upload.upload_attachments import ATTACHMENTS_COLUMN
from .upload.upload_table import UploadTable
from .upload.upload_plan_schema import parse_column_options
from .upload.upload_result import UploadResult
from specifyweb.specify.api.crud import create_obj
from .upload.uploadable import BatchEditJson


class DataSetTests(ApiTests):

    def test_reset_uploadplan_to_null(self) -> None:
        c = Client()
        c.force_login(self.specifyuser)
        response = c.post(
            "/api/workbench/dataset/",
            data={
                "name": "Test data set",
                "columns": [],
                "rows": [],
                "importedfilename": "foobar",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        datasetid = data["id"]
        response = c.put(
            f"/api/workbench/dataset/{datasetid}/",
            data={
                "name": "Test data set modified",
                "uploadplan": {
                    "baseTableName": "preptype",
                    "uploadable": {
                        "uploadTable": {
                            "wbcols": {
                                "name": "Preparation Type",
                                "isloanable": "Is Loanable",
                            },
                            "static": {},
                            "toOne": {},
                            "toMany": {},
                        }
                    },
                },
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 204)
        response = c.put(
            f"/api/workbench/dataset/{datasetid}/",
            data={
                "name": "Test data set modified modified",
                "uploadplan": None,
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 204)
        dataset = Spdataset.objects.get(id=datasetid)
        self.assertEqual(dataset.uploadplan, None)

    def test_validate_dataset_without_uploading(self) -> None:
        client = Client()
        client.force_login(self.specifyuser)

        response = client.post(
            "/api/workbench/dataset/",
            data={
                "name": "Validation-only data set",
                "columns": ["Catalog Number"],
                "rows": [["900000001"]],
                "importedfilename": "validation.csv",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        dataset_id = json.loads(response.content)["id"]

        response = client.put(
            f"/api/workbench/dataset/{dataset_id}/",
            data={
                "uploadplan": {
                    "baseTableName": "collectionobject",
                    "uploadable": {
                        "uploadTable": {
                            "wbcols": {
                                "catalognumber": "Catalog Number",
                            },
                            "static": {},
                            "toOne": {},
                            "toMany": {},
                        }
                    },
                },
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 204)

        response = client.post(
            f"/api/workbench/validate/{dataset_id}/",
            data={"background": False},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(json.loads(response.content))

        dataset = Spdataset.objects.get(id=dataset_id)
        self.assertIsNone(dataset.uploaderstatus)
        self.assertIsNone(dataset.uploadresult)
        self.assertIsNotNone(dataset.rowresults)

        validation_results = [
            UploadResult.from_json(result)
            for result in json.loads(dataset.rowresults or "[]")
        ]
        self.assertEqual(len(validation_results), 1)
        self.assertFalse(validation_results[0].contains_failure())

        self.assertFalse(
            Collectionobject.objects.filter(
                collection=self.collection,
                catalognumber="900000001",
            ).exists()
        )

    def test_create_record_set(self) -> None:
        c = Client()
        c.force_login(self.specifyuser)
        response = c.post(
            "/api/workbench/dataset/",
            data={
                "name": "Test data set",
                "columns": ["catno"],
                "rows": [["1"], ["2"], ["3"]],
                "importedfilename": "foobar",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        data = json.loads(response.content)
        datasetid = data["id"]
        response = c.put(
            f"/api/workbench/dataset/{datasetid}/",
            data={
                "name": "Test data set modified",
                "uploadplan": {
                    "baseTableName": "collectionobject",
                    "uploadable": {
                        "uploadTable": {
                            "wbcols": {
                                "catalognumber": "catno",
                            },
                            "static": {},
                            "toOne": {},
                            "toMany": {},
                        }
                    },
                },
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 204)

        dataset = Spdataset.objects.get(id=datasetid)
        results = uploader.do_upload_dataset(
            self.collection,
            self.agent.id,
            dataset,
            no_commit=False,
            allow_partial=False,
        )
        
        # ignoring this mympy type error becuase mypy deduces that the type of `uploadresult` is 
        # Any | None. we know it is a JSONField, but since that is a field of the parent of Spdataset, mypy can't find it.
        # TODO (mypy): figure out how to tell mypy that uploadresult is iterable
        self.assertTrue(dataset.uploadresult["success"]) #type: ignore

        response = c.post(
            f"/api/workbench/create_recordset/{datasetid}/",
            data={"name": "Foobar upload", "remarks": ""},
        )
        self.assertEqual(response.status_code, 201)
        recordset_id = json.loads(response.content)

        rs = Recordset.objects.get(id=recordset_id)
        self.assertEqual(rs.recordsetitems.count(), 3)

    # [WorkBench] Preserve imported data and mapping after reopening a dataset
    def test_preserve_imported_data_and_mapping(self) -> None:
        client = Client()
        client.force_login(self.specifyuser)

        columns = ["Catalog Number", "Remarks"]
        rows = [["123", "First row"], ["456", "Second row"]]
        uploadplan = {
            "baseTableName": "collectionobject",
            "uploadable": {
                "uploadTable": {
                    "wbcols": {
                        "catalognumber": "Catalog Number",
                        "remarks": "Remarks",
                    },
                    "static": {},
                    "toOne": {},
                    "toMany": {},
                }
            },
        }

        response = client.post(
            "/api/workbench/dataset/",
            data={
                "name": "Imported dataset",
                "columns": columns,
                "rows": rows,
                "importedfilename": "records.csv",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        datasetid = json.loads(response.content)["id"]

        response = client.put(
            f"/api/workbench/dataset/{datasetid}/",
            data={"uploadplan": uploadplan},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 204)

        response = client.get(f"/api/workbench/dataset/{datasetid}/")
        self.assertEqual(response.status_code, 200)
        dataset = json.loads(response.content)

        self.assertEqual(dataset["columns"], columns)
        self.assertEqual(
            dataset["rows"],
            [row + [""] for row in rows],
        )
        self.assertEqual(dataset["uploadplan"], uploadplan)

    def test_mapping_import_preserves_column_order(self) -> None:
        self.client.force_login(self.specifyuser)
        plan = {
            "baseTableName": "collectionobject",
            "uploadable": {
                "uploadTable": {
                    "wbcols": {"catalognumber": "Cat #", "remarks": "Remarks"},
                    "static": {},
                    "toOne": {},
                    "toMany": {},
                }
            },
        }
        order = ["Remarks", "Unmapped", "Cat #"]
        for columns, visualorder, rows, expected in (
            ([], None, [], order),
            (
                [ATTACHMENTS_COLUMN], None, [["image.jpg", ""]],
                [ATTACHMENTS_COLUMN, *order],
            ),
            (
                ["Keep", "Cat #"], [1, 0], [["note", "123", ""]],
                ["Cat #", "Keep", "Remarks", "Unmapped"],
            ),
        ):
            with self.subTest(columns=columns):
                dataset = Spdataset.objects.create(
                    name="Mapping destination",
                    collection=self.collection,
                    specifyuser=self.specifyuser,
                    columns=columns,
                    visualorder=visualorder,
                    data=rows,
                )
                url = f"/api/workbench/dataset/{dataset.id}/"
                response = self.client.put(
                    url, {"uploadplan": plan, "columnOrder": order},
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 204)
                saved = self.client.get(url).json()
                displayed = saved["columns"]
                if saved["visualorder"] is not None:
                    displayed = [displayed[index] for index in saved["visualorder"]]
                self.assertEqual(displayed, expected)
                self.assertEqual(saved["uploadplan"], plan)
                padding = [""] * (len(expected) - len(columns))
                self.assertEqual(
                    saved["rows"], [row[:-1] + padding + row[-1:] for row in rows]
                )

                response = self.client.put(
                    url, {"uploadplan": plan, "columnOrder": ["Cat #", "Cat #"]},
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertEqual(self.client.get(url).json(), saved)

class ChangeOwnershipTests(ApiTests):
    def setUp(self) -> None:
        super().setUp()
        self.new_owner = Specifyuser.objects.create(
            isloggedin=False,
            isloggedinreport=False,
            name="newowner",
            password="unused", # noqa: S106 - non-secret test fixture
        )
        Agent.objects.create(
            agenttype=0,
            lastname="New Owner",
            division=self.division,
            specifyuser=self.new_owner,
        )
        self.dataset = Spdataset.objects.create(
            name="Ownership transfer dataset",
            importedfilename="records.csv",
            columns=["Catalog Number", "Remarks"],
            data=[["100", "First row"], ["200", "Second row"]],
            collection=self.collection,
            specifyuser=self.specifyuser,
        )
        self.client = Client()
        self.client.force_login(self.specifyuser)

    def test_transfer_dataset_ownership(self) -> None:
        response = self.client.post(
            f"/api/workbench/transfer/{self.dataset.id}/",
            data={"specifyuserid": self.new_owner.id},
        )

        self.assertEqual(response.status_code, 204)

        self.dataset.refresh_from_db()
        self.assertEqual(self.dataset.specifyuser, self.new_owner)
        self.assertEqual(
            self.dataset.columns,
            ["Catalog Number", "Remarks"],
        )
        self.assertEqual(
            self.dataset.data,
            [["100", "First row"], ["200", "Second row"]],
        )

        message = Message.objects.get(user=self.new_owner)
        self.assertEqual(
            json.loads(message.content),
            {
                "type": "dataset-ownership-transferred",
                "previous-owner-name": self.specifyuser.name,
                "dataset-name": self.dataset.name,
                "dataset-id": str(self.dataset.id),
            },
        )

    def test_transfer_dataset_requires_permission(self) -> None:
        UserPolicy.objects.filter(specifyuser=self.specifyuser).delete()

        response = self.client.post(
            f"/api/workbench/transfer/{self.dataset.id}/",
            data={"specifyuserid": self.new_owner.id},
        )

        self.assertEqual(response.status_code, 403)
        self.dataset.refresh_from_db()
        self.assertEqual(self.dataset.specifyuser, self.specifyuser)
        self.assertFalse(Message.objects.filter(user=self.new_owner).exists())

    def test_only_dataset_owner_can_transfer(self) -> None:
        self._add_user_policy(self.new_owner)
        self.client.force_login(self.new_owner)

        response = self.client.post(
            f"/api/workbench/transfer/{self.dataset.id}/",
            data={"specifyuserid": self.new_owner.id},
        )

        self.assertEqual(response.status_code, 403)
        self.dataset.refresh_from_db()
        self.assertEqual(self.dataset.specifyuser, self.specifyuser)
        self.assertFalse(Message.objects.filter(user=self.new_owner).exists())

    def test_transfer_dataset_rejects_invalid_user(self) -> None:
        invalid_user_id = (
            Specifyuser.objects.order_by("-id").values_list("id", flat=True).first()
            or 0
        ) + 1

        response = self.client.post(
            f"/api/workbench/transfer/{self.dataset.id}/",
            data={"specifyuserid": invalid_user_id},
        )

        self.assertEqual(response.status_code, 400)
        self.dataset.refresh_from_db()
        self.assertEqual(self.dataset.specifyuser, self.specifyuser)
        self.assertFalse(Message.objects.exists())

class AuditLogTests(ApiTests):
    def setUp(self) -> None:
        super().setUp()

    def test_CO_to_one_relationship_logging(self) -> None:
        event_0 = create_obj(self.collection, self.agent, "Collectingevent", {
            "stationfieldnumber":"betest0",
            "discipline":self.discipline
        })
        event_1= create_obj(self.collection, self.agent, 'Collectingevent', {
            "stationfieldnumber":"betest1",
            "discipline":self.discipline
        })

        obj_data = {
            "catalognumber":"111111111",
            "collectingevent":event_0,
            "collectionmemberid":self.collection.id,
            "collection":self.collection,
            "version":0
        }
        collection_object=create_obj(self.collection, self.agent, "Collectionobject", obj_data)


        plan = UploadTable(
            name="Collectionobject",
            wbcols={"catalognumber":parse_column_options("catno")},
            overrideScope=None,
            static={},
            toMany={},
            toOne={
                "collectingevent":UploadTable(
                    name="Collectingevent",
                    wbcols={"stationfieldnumber":parse_column_options("eventid")},
                    overrideScope=None,
                    static={},
                    toOne={},
                    toMany={}
                )
            }
        )
        data = [
                {"catno":collection_object.catalognumber, "eventid":event_1.stationfieldnumber}
        ]

        batch_edit_packs: list[BatchEditJson | None]=[
                BatchEditJson(
                    self={"id": int(collection_object.id), "version":int(collection_object.version), "ordernumber":None},
                    to_one={},
                    to_many={}
                ), 
        ]

        upload_results=uploader.do_upload(self.collection, data, plan, self.agent.id, batch_edit_packs=batch_edit_packs)
        self.assertFalse(any(map(lambda obj : obj.contains_failure(), upload_results)))
        latest_update: Spauditlogfield = Spauditlogfield.objects.order_by("timestampcreated")[0]
        recordid = latest_update.spauditlog.recordid if latest_update.spauditlog else None
        self.assertEqual(recordid, collection_object.id)
        self.assertEqual(latest_update.fieldname, "collectingevent")
