import json
from typing import Literal
from functools import partial
from specifyweb.specify.utils.func import Func
from specifyweb.specify.tests.test_api import get_table
from specifyweb.backend.stored_queries.batch_edit import make_dataset, run_batch_edit_query  # type: ignore
from specifyweb.backend.stored_queries.queryfield import QueryField, fields_from_json
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec
from specifyweb.backend.stored_queries.tests.test_batch_edit import props_builder
from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup
from specifyweb.backend.workbench.upload.auditor import (
    DEFAULT_AUDITOR_PROPS,
    AuditorProps,
    BatchEditPrefs,
)
from specifyweb.backend.workbench.upload.tests.base import UploadTestsBase
from specifyweb.backend.workbench.upload.upload import do_upload, do_upload_dataset
from specifyweb.backend.workbench.upload import auditcodes
from specifyweb.backend.workbench.upload.upload_result import (
    Deleted,
    FailedBusinessRule,
    MatchedAndChanged,
    MatchedMultiple,
    NoChange,
    NullRecord,
    PropagatedFailure,
    Uploaded,
    Updated,
    Matched,
    UploadResult,
)
from specifyweb.backend.workbench.upload.treerecord import RANK_KEY_DELIMITER
from specifyweb.backend.workbench.upload.upload_table import UploadTable
from specifyweb.backend.workbench.views import regularize_rows
from specifyweb.backend.workbench.models import Spdataset
from ..upload_plan_schema import parse_column_options, parse_plan, schema

from jsonschema import validate  # type: ignore

from specifyweb.specify.models import (
    Spauditlogfield,
    Collectionobject,
    Agent,
    Attachment,
    Preptype,
    Preparation,
    Collectingeventattribute,
    Collectingevent,
    Address,
    Agentspecialty,
    Collector,
    Collectionobjectattachment,
)

lookup_in_auditlog = lambda model, _id: get_table("Spauditlog").objects.filter(
    recordid=_id, tablenum=get_table(model).specify_model.tableId
)


def make_defer(match, null) -> AuditorProps:
    return AuditorProps(
        allow_delete_dependents=DEFAULT_AUDITOR_PROPS.allow_delete_dependents,
        batch_edit_prefs=BatchEditPrefs(deferForMatch=match, deferForNullCheck=null),
    )


class UpdateTests(UploadTestsBase):

    def test_attachment_update_rejects_stored_source_conflicts(self):
        cases = (
            (
                {"attachmentlocation": "image.jpg"},
                "resourceurl",
                "https://example.org/image.jpg",
            ),
            (
                {"resourceurl": "https://example.org/image.jpg"},
                "attachmentlocation",
                "image.jpg",
            ),
        )
        for stored, field, value in cases:
            for no_commit in (True, False):
                with self.subTest(field=field, no_commit=no_commit):
                    attachment = Attachment.objects.create(origfilename="image.jpg", **stored)
                    plan = UploadTable(
                        name="Attachment",
                        wbcols={field: parse_column_options("source")},
                        static={},
                        toOne={},
                        toMany={},
                    )
                    results = do_upload(
                        self.collection,
                        [{"source": value}],
                        plan,
                        self.agent.id,
                        batch_edit_packs=[{"self": {"id": attachment.id}}],
                        no_commit=no_commit,
                    )
                    self.assertIsInstance(results[0].record_result, FailedBusinessRule)
                    self.assertEqual(
                        results[0].record_result.payload["localizationKey"],
                        "attachmentSourceConflict",
                    )
                    attachment.refresh_from_db()
                    self.assertEqual(attachment.resourceurl, stored.get("resourceurl"))
                    self.assertEqual(
                        attachment.attachmentlocation, stored.get("attachmentlocation")
                    )

    def test_attachment_update_allows_explicit_source_replacement(self):
        cases = (
            (
                {"attachmentlocation": "image.jpg"},
                {"resourceurl": "https://example.org/image.jpg", "attachmentlocation": ""},
            ),
            (
                {"resourceurl": "https://example.org/image.jpg"},
                {"resourceurl": "", "attachmentlocation": "image.jpg"},
            ),
        )
        for stored, mapped in cases:
            for no_commit in (True, False):
                with self.subTest(stored=stored, no_commit=no_commit):
                    attachment = Attachment.objects.create(origfilename="image.jpg", **stored)
                    plan = UploadTable(
                        name="Attachment",
                        wbcols={field: parse_column_options(field) for field in mapped},
                        static={},
                        toOne={},
                        toMany={},
                    )
                    results = do_upload(
                        self.collection,
                        [mapped],
                        plan,
                        self.agent.id,
                        batch_edit_packs=[{"self": {"id": attachment.id}}],
                        no_commit=no_commit,
                    )
                    self.assertIsInstance(results[0].record_result, Updated)
                    attachment.refresh_from_db()
                    expected = (
                        stored if no_commit
                        else {key: value or None for key, value in mapped.items()}
                    )
                    self.assertEqual(attachment.resourceurl, expected.get("resourceurl"))
                    self.assertEqual(
                        attachment.attachmentlocation, expected.get("attachmentlocation")
                    )

    def test_basic_save(self):
        plan_json = {
            "baseTableName": "collectionobject",
            "uploadable": {
                "uploadTable": {
                    "wbcols": {
                        "catalognumber": "Catno",
                        "integer1": "Reference Number",
                        "remarks": "Remarks field",
                    },
                    "static": {},
                    "toOne": {},
                    "toMany": {},
                }
            },
        }
        validate(plan_json, schema)
        plan = parse_plan(plan_json)
        data = [
            {"Catno": "1", "Reference Number": "10", "Remarks field": "Foo"},
            {"Catno": "2", "Reference Number": "8982", "Remarks field": "Bar"},
            {
                "Catno": "1029",
                "Remarks field": "FizzBuzz",
                "Reference Number": "",
            },
            {
                "Catno": "9024",
                "Remarks field": "Should be created",
                "Reference Number": "",
            },
            {"Catno": "89282", "Remarks field": "Reference", "Reference Number": "292"},
        ]
        co_0 = get_table("collectionobject").objects.create(
            catalognumber="1".rjust(9, "0"),
            integer1=10,  # This would be no change
            remarks="OriginalRemarks",
            collection=self.collection,
        )
        co_1 = get_table("collectionobject").objects.create(
            catalognumber="2".rjust(9, "0"),
            integer1=92,
            remarks="Foo",
            collection=self.collection,
        )
        co_2 = get_table("collectionobject").objects.create(
            catalognumber="1029".rjust(9, "0"),
            integer1=92,
            remarks="PaleoObject",
            collection=self.collection,
        )
        co_3 = get_table("collectionobject").objects.create(
            catalognumber="89282".rjust(9, "0"),
            integer1=292,
            remarks="Reference",
            collection=self.collection,
        )
        batch_edit_packs = [
            {"self": {"id": co_0.id, "version": 0, "ordernumber": None}},
            {"self": {"id": co_1.id, "version": 0, "ordernumber": None}},
            {"self": {"id": co_2.id, "version": 0, "ordernumber": None}},
            None,
            {"self": {"id": co_3.id, "version": 0, "ordernumber": None}},
        ]
        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=batch_edit_packs,
        )
        for r in results[:3]:
            self.assertIsInstance(r.record_result, Updated)

        self.assertIsInstance(results[3].record_result, Uploaded)
        self.assertIsInstance(results[4].record_result, NoChange)

        co_0.refresh_from_db()
        co_1.refresh_from_db()
        co_2.refresh_from_db()
        co_3.refresh_from_db()

        self.assertEqual(co_0.integer1, 10)
        self.assertEqual(co_0.remarks, "Foo")

        self.assertEqual(co_1.integer1, 8982)
        self.assertEqual(co_1.remarks, "Bar")

        self.assertIsNone(co_2.integer1)
        self.assertEqual(co_2.remarks, "FizzBuzz")

        changed_columns = [
            ["Remarks field"],
            ["Reference Number", "Remarks field"],
            ["Reference Number", "Remarks field"],
        ]

        static_mapping = plan_json["uploadable"]["uploadTable"]["wbcols"]

        for _changed_columns, result in zip(changed_columns, results[:3]):
            self.assertCountEqual(result.record_result.info.columns, _changed_columns)
            co_entries = lookup_in_auditlog(
                "Collectionobject", result.record_result.get_id()
            )
            self.assertEqual(1, co_entries.count())
            entry = co_entries.first()
            self.assertEqual(auditcodes.UPDATE, entry.action)
            self.assertEqual(self.agent.id, entry.createdbyagent_id)
            log_fields = Spauditlogfield.objects.filter(spauditlog=entry)
            self.assertEqual(log_fields.count(), len(_changed_columns))
            for log_field in log_fields:
                self.assertTrue(static_mapping[log_field.fieldname] in _changed_columns)
                self.assertEqual(log_field.createdbyagent_id, self.agent.id)

        # The the non-modified record shouldn't be in the audit log
        self.assertEqual(
            0,
            lookup_in_auditlog(
                "Collectionobject", results[4].record_result.get_id()
            ).count(),
        )


class OneToOneUpdateTests(UploadTestsBase):
    def setUp(self):
        super().setUp()
        self.plan = UploadTable(
            name="Collectionobject",
            wbcols={
                "catalognumber": parse_column_options("catno"),
            },
            overrideScope=None,
            static={},
            toMany={},
            toOne={
                "collectionobjectattribute": UploadTable(
                    name="collectionobjectattribute",
                    wbcols={"number1": parse_column_options("number")},
                    static={},
                    toOne={},
                    toMany={},
                )
            },
        )

    def inserted_to_pack(self, inserted):
        return [
            {
                "self": {"id": co.id},
                "to_one": {"collectionobjectattribute": {"self": {"id": coa.id}}},
            }
            for (co, coa) in inserted
        ]

    def make_co_coa_pair(self, data):
        inserted = []
        for record in data:
            coa = get_table("Collectionobjectattribute").objects.create(
                collectionmemberid=self.collection.id
            )
            co = get_table("Collectionobject").objects.create(
                collection=self.collection,
                catalognumber=record["catno"].zfill(9),
                collectionobjectattribute=coa,
            )
            inserted.append((co, coa))
        return inserted

    def test_one_to_one_updates(self):
        plan = self.plan
        data = [
            {"catno": "9090", "number": "762"},
            {"catno": "9022", "number": "212"},
            {"catno": "1221", "number": "121"},
        ]

        inserted = self.make_co_coa_pair(data)
        batch_edit_pack = self.inserted_to_pack(inserted)

        self._update(inserted[0][1], {"number1": 102})
        self._update(inserted[1][1], {"number1": 212})
        self._update(inserted[2][1], {"number1": 874})

        co_to_create = get_table("Collectionobject").objects.create(
            collection=self.collection,
            catalognumber="88".zfill(9),
        )

        co_to_create_2 = get_table("Collectionobject").objects.create(
            collection=self.collection,
            catalognumber="42".zfill(9),
        )

        data = [*data, {"catno": "88", "number": "902"}, {"catno": "42", "number": ""}]
        batch_edit_pack = [
            *batch_edit_pack,
            {"self": {"id": co_to_create.id}},
            {"self": {"id": co_to_create_2.id}},
        ]
        results = do_upload(
            self.collection, data, plan, self.agent.id, batch_edit_packs=batch_edit_pack
        )

        correct = [
            (NoChange, coa_result)
            for coa_result in [Updated, NoChange, Updated, Uploaded, NullRecord]
        ]

        for _id, result in enumerate(zip(results, correct)):
            top, (co_result, coa_result) = result
            msg = f"failed at {_id}"
            self.assertIsInstance(top.record_result, co_result, msg)
            self.assertIsInstance(
                top.toOne["collectionobjectattribute"].record_result, coa_result, msg
            )
            coa_id = top.toOne["collectionobjectattribute"].record_result.get_id()
            # Do a fresh sync and assert that the relationship was truly established
            self.assertEqual(
                get_table("Collectionobject")
                .objects.get(id=top.record_result.get_id())
                .collectionobjectattribute_id,
                coa_id,
            )

    def test_one_to_one_deleting_no_hidden(self):

        # We don't epect matching to happen. Also, match is a lower "priority".
        # The code is smart enough to be as strict as possible when there is ambiguity. This tests that.
        for defer in [
            BatchEditPrefs(deferForMatch=True, deferForNullCheck=False),
            BatchEditPrefs(deferForMatch=True, deferForNullCheck=True),
        ]:

            data = [
                dict(catno="9090", number=""),
                dict(catno="22222", number=""),
                dict(catno="122", number=""),
            ]
            inserted = self.make_co_coa_pair(data)
            batch_edit_pack = self.inserted_to_pack(inserted)

            self._update(inserted[0][1], {"number1": 102})
            self._update(inserted[1][1], {"number1": 212})

            results = do_upload(
                self.collection,
                data,
                self.plan,
                self.agent.id,
                batch_edit_packs=batch_edit_pack,
                auditor_props=AuditorProps(
                    allow_delete_dependents=DEFAULT_AUDITOR_PROPS.allow_delete_dependents,
                    batch_edit_prefs=defer,
                ),
            )
            for result in results:
                self.assertIsInstance(result.record_result, NoChange)
                self.assertIsInstance(
                    result.toOne["collectionobjectattribute"].record_result, Deleted
                )

            self.assertFalse(
                get_table("Collectionobjectattribute")
                .objects.filter(id__in=[coa.id for coa in Func.second(inserted)])
                .exists()
            )

            get_table("Collectionobject").objects.all().delete()
            get_table("Collectionobjectattribute").objects.all().delete()

    def test_one_to_one_deleting_hidden(self):

        def _make_data():
            data = [
                dict(catno="9090", number=""),
                dict(catno="22222", number=""),
                dict(catno="122", number=""),
            ]
            inserted = self.make_co_coa_pair(data)
            batch_edit_pack = self.inserted_to_pack(inserted)

            self._update(
                inserted[0][1],
                {"number1": 102, "number2": 212, "text22": "hidden value"},
            )
            self._update(
                inserted[1][1],
                {"number1": 212, "number2": 764, "text22": "hidden value for coa"},
            )
            self._update(
                inserted[2][1],
                {
                    "number1": 874,
                    "number6": 822,
                    "text22": "hidden value for another coa",
                },
            )

            return data, inserted, batch_edit_pack

        data, inserted, batch_edit_pack = _make_data()

        results = do_upload(
            self.collection,
            data,
            self.plan,
            self.agent.id,
            batch_edit_packs=batch_edit_pack,
            auditor_props=make_defer(match=True, null=False),
        )
        for result in results:
            self.assertIsInstance(result.record_result, NoChange)
            # Records cannot be deleted now
            self.assertIsInstance(
                result.toOne["collectionobjectattribute"].record_result, Updated
            )

        get_table("Collectionobject").objects.all().delete()
        get_table("Collectionobjectattribute").objects.all().delete()

        data, _, batch_edit_pack = _make_data()

        results = do_upload(
            self.collection,
            data,
            self.plan,
            self.agent.id,
            batch_edit_packs=batch_edit_pack,
            auditor_props=make_defer(match=True, null=True),
        )
        for result in results:
            self.assertIsInstance(result.record_result, NoChange)
            self.assertIsInstance(
                result.toOne["collectionobjectattribute"].record_result, Deleted
            )

        self.assertFalse(
            get_table("Collectionobjectattribute")
            .objects.filter(id__in=[coa.id for coa in Func.second(inserted)])
            .exists()
        )


class TreeUpdateTests(UploadTestsBase):
    def setUp(self):
        super().setUp()
        self._make_taxon_records()


    def _make_taxon_records(self):
        Taxon = get_table("Taxon")

        treedef_items = self.taxontreedef.treedefitems.order_by("rankid").all()
        get_rank = partial(UploadTestsBase.get_treedefitem_at_rankid, treedef_items)
        root = Taxon.objects.create(
            name="Life",
            fullname="Life",
            parent=None,
            version=1,
            definition=self.taxontreedef,
            definitionitem=get_rank(0)
        )
        kingdom = Taxon.objects.create(
            name="Animalia",
            fullname="Animalia",
            parent=root,
            version=1,
            definition=self.taxontreedef,
            definitionitem=get_rank(10)
        )
        phylum = Taxon.objects.create(
            name="Chordata",
            fullname="Chordata",
            parent=kingdom,
            version=1,
            definition=self.taxontreedef,
            definitionitem=get_rank(30)
        )
        clazz = Taxon.objects.create(
            name="Myxini",
            fullname="Myxini",
            parent=phylum,
            version=1,
            definition=self.taxontreedef,
            definitionitem=get_rank(60)
        )
        order = Taxon.objects.create(
            name="Myxiniformes",
            fullname="Myxiniformes",
            parent=clazz,
            version=1,
            definition=self.taxontreedef,
            definitionitem=get_rank(100)
        )
        family = Taxon.objects.create(
            name="Myxinidae",
            fullname="Myxinidae",
            parent=order,
            version=1,
            definition=self.taxontreedef,
            definitionitem=get_rank(140)
        )
        self.family_node = family
        self._genus_rank = get_rank(180)
        self._species_rank = get_rank(220)

    def _create_genus(self, genus_name: str):
        Taxon = get_table("Taxon")
        genus, created = Taxon.objects.get_or_create(
            name=genus_name,
            fullname=genus_name,
            parent=self.family_node,
            definition=self.taxontreedef,
            definitionitem=self._genus_rank,
            defaults={
                "version": 1
            }
        )
        return genus

    def _create_genus_and_species(self, genus_name: str, species_name: str):
        Taxon = get_table("Taxon")
        genus = self._create_genus(genus_name)
        species, created = Taxon.objects.get_or_create(
            name=species_name,
            fullname=f"{genus_name} {species_name}",
            parent=genus,
            definition=self.taxontreedef,
            definitionitem=self._species_rank,
            defaults={
                "version": 1
            }
        )
        return genus, species

    def _upload_collection_objects(self, datas: list[dict]):
        Collectionobject = get_table("Collectionobject")
        result = []
        for data in datas:
            co = Collectionobject.objects.create(
                catalognumber=data["catalogNumber"],
                version=1,
                collection=self.collection,
            )
            uploaded_row = {"collectionobject": co}
            determinations_and_taxa = self._upload_determinations_and_taxa(co.pk, data)
            uploaded_row.update(determinations_and_taxa)
            result.append(uploaded_row)
        return result


    def _upload_determinations_and_taxa(self, co_id: int, data: dict):
        Determination = get_table("Determination")

        has_genus = "genus" in data
        has_species = "species" in data
        genus, species = None, None

        if has_genus and has_species:
            genus_name, species_name = data["genus"], data["species"]
            genus, species = self._create_genus_and_species(genus_name, species_name)
        elif has_genus and not has_species:
            genus = self._create_genus(data["genus"])
        elif not has_genus and has_species:
            raise ValueError("Unssuported test case: Species applied without Genus in test data")

        resolved_node = species if species is not None else genus if genus is not None else self.family_node

        determination = Determination.objects.create(
            collectionobject_id=co_id,
            iscurrent=True,
            version=1,
            taxon=resolved_node,
            preferredtaxon=resolved_node,
        )

        return {"determination": determination, "taxon": resolved_node, "genus": genus, "species": species}

    def _records_to_batchedit_pack(self, uploaded: list[dict]):
        return [self._record_to_batchedit_pack(record) for record in uploaded]

    def _record_to_batchedit_pack(self, record: dict):
        pack = {
            "self": {
                "id": record["collectionobject"].pk,
                "ordernumber": None,
                "version": record["collectionobject"].version
            },
            "to_many": {
                "determinations": [
                    {
                        "self": {
                            "id": record["determination"].pk,
                            "ordernumber": None,
                            "version": record["determination"].version
                        },
                        "to_one": {
                            "taxon": self._record_to_taxon_pack(record)
                        }
                    }
                ]
            }
        }
        return pack

    def _record_to_taxon_pack(self, record: dict):
        actual_record = {
            "self": {
                "id": record["taxon"].pk,
                "ordernumber": None,
                "version": record["taxon"].version
            }
        }
        if record.get("genus", None) is not None:
            taxon_to_one = actual_record.setdefault("to_one", {})
            taxon_to_one[self._rank_to_formatted("Genus", include_id=True)] = {
                "self": {
                    "id": record["genus"].pk,
                    "ordernumber": None,
                    "version": record["genus"].version
                }
            }

        if record.get("species", None) is not None:
            taxon_to_one = actual_record.setdefault("to_one", {})
            taxon_to_one[self._rank_to_formatted("Species", include_id=True)] = {
                "self": {
                    "id": record["species"].pk,
                    "ordernumber": None,
                    "version": record["species"].version
                }
            }
        return actual_record

    def _rank_to_formatted(self, rank_name: str, include_id: bool = False):
        tree_id = self.taxontreedef.pk
        tree_name = self.taxontreedef.name
        final = [tree_name, rank_name]
        if include_id:
            final.append(str(tree_id))
        return RANK_KEY_DELIMITER.join(final)

    def _uploaded_to_data_set(self, data_to_upload: list[dict], columns: list[str]):
        data = []
        for row in data_to_upload:
            final_row = {}
            for col in columns:
                value = row.get(col, "")
                final_row[col] = value
            data.append(final_row)
        return data

    # See https://github.com/specify/specify7/issues/8469
    def test_batch_edit_tree_not_unlinked(self):
        tree_id = self.taxontreedef.pk
        upload_plan_json = {"baseTableName":"Collectionobject","uploadable":{"uploadTable":{"wbcols":{"catalognumber":"catalogNumber"},"static":{},"toOne":{},"toMany":{"determinations":[{"wbcols":{},"static":{},"toOne":{"taxon":{"treeRecord":{"ranks":{self._rank_to_formatted("Genus"):{"treeNodeCols":{"name":"genus"},"treeId":tree_id},self._rank_to_formatted("Species"):{"treeNodeCols":{"name":"species"},"treeId":tree_id},self._rank_to_formatted("Subgenus"):{"treeNodeCols":{"name":"subgenus"},"treeId":tree_id},self._rank_to_formatted("Subspecies"):{"treeNodeCols":{"name":"subspecies"},"treeId":tree_id}}}}},"toMany":{}}]}}}}
        upload_plan = parse_plan(upload_plan_json)
        data_to_upload = [
            {"catalogNumber": "1".zfill(9)},
            {"catalogNumber": "2".zfill(9), "genus": "Myxine"},
            {"catalogNumber": "3".zfill(9), "genus": "Myxine", "species": "capensis"},
            {"catalogNumber": "4".zfill(9), "genus": "Eptatretus", "species": "sheni"},
        ]
        uploaded_data = self._upload_collection_objects(data_to_upload)
        batch_edit_pack = self._records_to_batchedit_pack(uploaded_data)

        data = self._uploaded_to_data_set(data_to_upload, ["catalogNumber", "genus", "species", "subgenus", "subspecies"])

        results = do_upload(
            collection=self.collection,
            rows=data,
            upload_plan=upload_plan,
            uploading_agent_id=self.agent.id,
            batch_edit_packs=batch_edit_pack
        )
        # Ensure the CollectionObject determined to Family is still determined to Family
        collection_object = get_table("Collectionobject").objects.get(
            catalognumber="1".zfill(9),
            collection=self.collection
        )
        determination = collection_object.determinations.get()
        self.assertEqual(determination.taxon_id, self.family_node.pk)
        self.assertEqual(determination.preferredtaxon_id, self.family_node.pk)

        for result in results:
            assert isinstance(result.record_result, NoChange), "CO was changed by BatchEdit!"
            det_result = result.toMany["determinations"][0]
            assert isinstance(det_result.record_result, NoChange), "Determination was changed by BatchEdit"
            tax_result = det_result.toOne["taxon"]
            assert isinstance(tax_result.record_result, Matched), "Taxon was not matched by BatchEdit"

# I can see why this might be a bad idea, but want to playaround with making unittests completely end-to-end at least for some type
# So we start from query and end with batch-edit results as the core focus of all these tests.
# This also allows for more complicated tests, with less manual work + self checking.
class SQLUploadTests(SQLAlchemySetup, UploadTestsBase):
    def setUp(self):
        super().setUp()
        self.build_props = props_builder(self, SQLUploadTests.test_session_context)
        Collectionobject.objects.all().delete()
        Collectingevent.objects.all().delete()
        self.test_agent_1 = Agent.objects.create(
            firstname="John", lastname="Doe", division=self.division, agenttype=0
        )
        self.test_agent_2 = Agent.objects.create(
            firstname="Jame", division=self.division, agenttype=1
        )
        self.test_agent_3 = Agent.objects.create(
            firstname="Jame", lastname="Blo", division=self.division, agenttype=1
        )
        self.test_agent_4 = Agent.objects.create(
            firstname="John", lastname="Doe", division=self.division, agenttype=1
        )

        self.cea_1 = Collectingeventattribute.objects.create(
            integer1=78, discipline=self.discipline
        )
        self.ce_1 = Collectingevent.objects.create(
            stationfieldnumber="test_sfn_1",
            collectingeventattribute=self.cea_1,
            discipline=self.discipline,
            remarks="hidden value",
        )

        self.cea_2 = Collectingeventattribute.objects.create(
            integer1=22, discipline=self.discipline
        )
        self.ce_2 = Collectingevent.objects.create(
            stationfieldnumber="test_sfn_2",
            collectingeventattribute=self.cea_2,
            discipline=self.discipline,
            remarks="hidden value2",
        )

        self.co_1 = Collectionobject.objects.create(
            catalognumber="7924".zfill(9),
            cataloger=self.test_agent_1,
            remarks="test_field",
            collectingevent=self.ce_1,
            collection=self.collection,
        )
        self.co_2 = Collectionobject.objects.create(
            catalognumber="0102".zfill(9),
            cataloger=self.test_agent_1,
            remarks="some remarks field",
            collectingevent=self.ce_1,
            collection=self.collection,
        )
        self.co_3 = Collectionobject.objects.create(
            catalognumber="1122".zfill(9),
            cataloger=self.test_agent_2,
            remarks="remarks for collection",
            collectingevent=self.ce_2,
            collection=self.collection,
        )

        self.preptype = Preptype.objects.create(
            name="testPrepType",
            isloanable=False,
            collection=self.collection,
        )
        self.co_1_prep_1 = Preparation.objects.create(
            collectionobject=self.co_1,
            text1="Value for preparation",
            countamt=20,
            preptype=self.preptype,
        )
        self.co_1_prep_2 = Preparation.objects.create(
            collectionobject=self.co_1,
            text1="Second value for preparation",
            countamt=5,
            preptype=self.preptype,
        )
        self.co_1_prep_3 = Preparation.objects.create(
            collectionobject=self.co_1,
            text1="Third value for preparation",
            countamt=88,
            preptype=self.preptype,
        )

        self.co_2_prep_1 = Preparation.objects.create(
            collectionobject=self.co_2,
            text1="Value for preparation for second CO",
            countamt=89,
            preptype=self.preptype,
        )
        self.co_2_prep_2 = Preparation.objects.create(
            collectionobject=self.co_2, countamt=27, preptype=self.preptype
        )

        self.co_3_prep_1 = Preparation.objects.create(
            collectionobject=self.co_3,
            text1="Needs to be deleted",
            preptype=self.preptype,
        )

        self.co_1_attachment = Attachment.objects.create(
            origfilename="co_1.jpg",
            attachmentlocation="co_1.jpg",
            title="CO 1 Attachment",
        )
        self.co_2_attachment = Attachment.objects.create(
            origfilename="co_2.jpg",
            attachmentlocation="co_2.jpg",
            title="CO 2 Attachment",
        )
        self.co_3_attachment = Attachment.objects.create(
            origfilename="co_3.jpg",
            attachmentlocation="co_3.jpg",
            title="CO 3 Attachment",
        )

        self.co_1_attachment_link = Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id,
            collectionobject=self.co_1,
            attachment=self.co_1_attachment,
            ordinal=0,
        )
        self.co_2_attachment_link = Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id,
            collectionobject=self.co_2,
            attachment=self.co_2_attachment,
            ordinal=0,
        )
        self.co_3_attachment_link = Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id,
            collectionobject=self.co_3,
            attachment=self.co_3_attachment,
            ordinal=0,
        )

    def _build_props(self, query_fields, base_table):
        raw = self.build_props(query_fields, base_table)
        raw["session_maker"] = self.__class__.test_session_context
        return raw

    def make_query(self, field_spec, sort_type):
        return QueryField(
            fieldspec=field_spec,
            op_num=8,
            value=None,
            negate=False,
            display=True,
            format_name=None,
            sort_type=sort_type,
        )

    def enforcer(
        self, result: UploadResult, valid_results=[NoChange, NullRecord, Matched]
    ):
        self.assertTrue(
            any(isinstance(result.record_result, valid) for valid in valid_results),
            f"Failed for {result.record_result}",
        )
        to_one = list([self.enforcer(result) for result in result.toOne.values()])
        to_many = list(
            [self.enforcer(result) for result in _results]
            for _results in result.toMany.values()
        )

    def test_no_op(self):
        query_paths = [
            ["catalognumber"],
            ["integer1"],
            ["cataloger", "firstname"],
            ["cataloger", "lastname"],
            ["preparations", "countamt"],
            ["preparations", "text1"],
            ["collectingevent", "stationfieldnumber"],
            ["collectingevent", "collectingeventattribute", "integer1"],
        ]
        added = [("Collectionobject", *path) for path in query_paths]

        query_fields = [
            self.make_query(QueryFieldSpec.from_path(path), 0) for path in added
        ]

        props = self._build_props(query_fields, "Collectionobject")

        (headers, rows, packs, plan_json, _) = run_batch_edit_query(props)

        regularized_rows = regularize_rows(len(headers), rows)

        dicted = [dict(zip(headers, row)) for row in regularized_rows]

        validate(plan_json, schema)
        plan = parse_plan(plan_json)

        results = do_upload(
            self.collection, dicted, plan, self.agent.id, batch_edit_packs=packs
        )

        # We didn't change anything, nothing should change. verify just that
        list([self.enforcer(result) for result in results])

    def test_batch_edit_attachment_updates_existing_record(self):
        query_paths = [
            ["catalognumber"],
            ["collectionobjectattachments", "attachment", "title"],
        ]

        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )

        self.assertEqual(
            pack[0]["to_many"]["collectionobjectattachments"][0]["to_one"]["attachment"]["self"]["id"],
            self.co_1_attachment.id,
        )
        self.assertIn(
            "attachment",
            plan.toMany["collectionobjectattachments"][0].toOne,
        )
        self.assertTrue(plan.toMany["collectionobjectattachments"][0].toOne["attachment"].preserveIdentity)

        data = [dict(zip(headers, row)) for row in rows]
        data[0]["Attachment title"] = "Updated CO 1 Attachment"

        initial_attachment_count = Attachment.objects.count()

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
        )

        self.assertIsInstance(results[0].record_result, NoChange)

        co_attachment_result = results[0].toMany["collectionobjectattachments"][0]
        self.assertIsInstance(co_attachment_result.record_result, NoChange)

        attachment_result = co_attachment_result.toOne["attachment"].record_result
        self.assertIsInstance(attachment_result, Updated)
        self.assertEqual(attachment_result.get_id(), self.co_1_attachment.id)

        self.co_1_attachment.refresh_from_db()
        self.co_1_attachment_link.refresh_from_db()

        self.assertEqual(self.co_1_attachment.title, "Updated CO 1 Attachment")
        self.assertEqual(
            self.co_1_attachment_link.attachment_id, self.co_1_attachment.id
        )
        self.assertEqual(Attachment.objects.count(), initial_attachment_count)
        self.enforce_in_log(self.co_1_attachment.id, "attachment", "UPDATE")

    def test_batch_edit_attachment_table_updates_existing_record(self):
        query_paths = [
            ["title"],
            ["origfilename"],
        ]

        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("attachment", query_paths)
        )

        attachment_ids = [row_pack["self"]["id"] for row_pack in pack]
        self.assertIn(self.co_1_attachment.id, attachment_ids)
        self.assertTrue(plan.preserveIdentity)

        row_index = attachment_ids.index(self.co_1_attachment.id)
        data = [dict(zip(headers, row)) for row in rows]
        data[row_index]["Attachment title"] = "Updated via Attachment Query"

        initial_attachment_count = Attachment.objects.count()

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
        )

        attachment_result = results[row_index].record_result
        self.assertIsInstance(attachment_result, Updated)
        self.assertEqual(attachment_result.get_id(), self.co_1_attachment.id)

        self.co_1_attachment.refresh_from_db()

        self.assertEqual(self.co_1_attachment.title, "Updated via Attachment Query")
        self.assertEqual(Attachment.objects.count(), initial_attachment_count)
        self.enforce_in_log(self.co_1_attachment.id, "attachment", "UPDATE")

    def test_batch_edit_rejects_url_on_managed_attachment(self):
        query_paths = [["title"], ["resourceurl"]]
        headers, rows, pack, plan = self.query_to_results(
            *self.make_query_fields("attachment", query_paths)
        )
        row_index = [entry["self"]["id"] for entry in pack].index(
            self.co_1_attachment.id
        )
        data = [dict(zip(headers, row)) for row in rows]
        url_column = headers[query_paths.index(["resourceurl"])]
        data[row_index][url_column] = "https://example.org/image.jpg"

        for no_commit in (True, False):
            with self.subTest(no_commit=no_commit):
                results = do_upload(
                    self.collection, data, plan, self.agent.id,
                    batch_edit_packs=pack, no_commit=no_commit,
                )
                result = results[row_index].record_result
                self.assertIsInstance(result, FailedBusinessRule)
                self.assertEqual(
                    result.payload["localizationKey"], "attachmentSourceConflict"
                )
                self.co_1_attachment.refresh_from_db()
                self.assertIsNone(self.co_1_attachment.resourceurl)

    def test_batch_edit_rejects_url_on_nested_managed_attachment(self):
        query_paths = [
            ["catalognumber"],
            ["collectionobjectattachments", "attachment", "resourceurl"],
        ]
        headers, rows, pack, plan = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )
        row_index = next(
            index for index, entry in enumerate(pack)
            if entry["self"]["id"] == self.co_1.id
        )
        data = [dict(zip(headers, row)) for row in rows]
        data[row_index][headers[1]] = "https://example.org/image.jpg"

        for no_commit in (True, False):
            with self.subTest(no_commit=no_commit):
                results = do_upload(
                    self.collection, data, plan, self.agent.id,
                    batch_edit_packs=pack, no_commit=no_commit,
                )
                link_result = results[row_index].toMany["collectionobjectattachments"][0]
                result = link_result.toOne["attachment"].record_result
                self.assertIsInstance(result, FailedBusinessRule)
                self.assertEqual(
                    result.payload["localizationKey"], "attachmentSourceConflict"
                )
                self.co_1_attachment.refresh_from_db()
                self.co_1_attachment_link.refresh_from_db()
                self.assertIsNone(self.co_1_attachment.resourceurl)
                self.assertEqual(self.co_1_attachment.attachmentlocation, "co_1.jpg")
                self.assertEqual(
                    self.co_1_attachment_link.attachment_id, self.co_1_attachment.id
                )

    def test_batch_edit_attachment_dataset_commit_updates_original_record(self):
        query_paths = [
            ["catalognumber"],
            ["collectionobjectattachments", "attachment", "title"],
        ]

        query_fields = [
            self.make_query(QueryFieldSpec.from_path(path), 0)
            for path in [("Collectionobject", *path) for path in query_paths]
        ]
        props = self._build_props(query_fields, "Collectionobject")

        (headers, rows, packs, plan_json, visual_order) = run_batch_edit_query(props)

        mapped_rows = [
            [*row, json.dumps({"batch_edit": pack})] for (row, pack) in zip(rows, packs)
        ]
        regularized_rows = regularize_rows(len(headers), mapped_rows, skip_empty=False)
        row_index = next(
            index
            for index, pack in enumerate(packs)
            if pack["self"]["id"] == self.co_1.id
        )

        dataset_rows = [row[:] for row in regularized_rows]
        attachment_title_index = headers.index("Attachment title")
        dataset_rows[row_index][attachment_title_index] = "Updated CO 1 Attachment"

        dataset_id, _ = make_dataset(
            user=self.specifyuser,
            collection=self.collection,
            name="attachment-batch-edit",
            headers=headers,
            regularized_rows=dataset_rows,
            agent=self.agent,
            json_upload_plan=plan_json,
            visual_order=visual_order,
        )

        dataset = Spdataset.objects.get(id=dataset_id)

        initial_attachment_count = Attachment.objects.count()
        results = do_upload_dataset(
            self.collection,
            self.agent.id,
            dataset,
            no_commit=False,
            allow_partial=False,
        )

        attachment_result = results[row_index].toMany["collectionobjectattachments"][0].toOne["attachment"].record_result
        self.assertIsInstance(attachment_result, Updated)
        self.assertEqual(attachment_result.get_id(), self.co_1_attachment.id)

        self.co_1_attachment.refresh_from_db()
        self.co_1_attachment_link.refresh_from_db()

        self.assertEqual(self.co_1_attachment.title, "Updated CO 1 Attachment")
        self.assertEqual(self.co_1_attachment_link.attachment_id, self.co_1_attachment.id)
        self.assertEqual(Attachment.objects.count(), initial_attachment_count)
        self.enforce_in_log(self.co_1_attachment.id, "attachment", "UPDATE")

    def _dataset_editing_a_preparation(self):
        query_paths = [
            ["catalognumber"],
            ["preparations", "countamt"],
            ["preparations", "text1"],
        ]
        query_fields = [
            self.make_query(QueryFieldSpec.from_path(("Collectionobject", *path)), 0)
            for path in query_paths
        ]
        props = self._build_props(query_fields, "Collectionobject")

        (headers, rows, packs, plan_json, visual_order) = run_batch_edit_query(props)

        mapped_rows = [
            [*row, json.dumps({"batch_edit": pack})] for (row, pack) in zip(rows, packs)
        ]
        regularized_rows = regularize_rows(len(headers), mapped_rows, skip_empty=False)
        row_index = next(
            index
            for index, pack in enumerate(packs)
            if pack["self"]["id"] == self.co_1.id
        )

        dataset_rows = [row[:] for row in regularized_rows]
        dataset_rows[row_index][headers.index("Preparation text1")] = "Edited by batch edit"

        dataset_id, _ = make_dataset(
            user=self.specifyuser,
            collection=self.collection,
            name="validate-batch-edit",
            headers=headers,
            regularized_rows=dataset_rows,
            agent=self.agent,
            json_upload_plan=plan_json,
            visual_order=visual_order,
        )
        return Spdataset.objects.get(id=dataset_id), row_index

    def test_validating_reports_changes_to_related_records(self):
        dataset, row_index = self._dataset_editing_a_preparation()

        results = do_upload_dataset(
            self.collection, self.agent.id, dataset, no_commit=True, allow_partial=False
        )

        self.assertIsInstance(
            results[row_index].toMany["preparations"][0].record_result, Updated
        )

    def test_validating_does_not_save_changes(self):
        dataset, _ = self._dataset_editing_a_preparation()

        do_upload_dataset(
            self.collection, self.agent.id, dataset, no_commit=True, allow_partial=False
        )

        self.co_1_prep_1.refresh_from_db()
        self.assertEqual(self.co_1_prep_1.text1, "Value for preparation")

    def test_validating_does_not_mark_the_data_set_uploaded(self):
        dataset, _ = self._dataset_editing_a_preparation()

        do_upload_dataset(
            self.collection, self.agent.id, dataset, no_commit=True, allow_partial=False
        )

        dataset.refresh_from_db()
        self.assertIsNotNone(dataset.rowresults)
        self.assertIsNone(dataset.uploadresult)
        self.assertFalse(dataset.was_uploaded())

    def test_a_validated_data_set_can_be_committed(self):
        dataset, _ = self._dataset_editing_a_preparation()

        do_upload_dataset(
            self.collection, self.agent.id, dataset, no_commit=True, allow_partial=False
        )
        do_upload_dataset(
            self.collection, self.agent.id, dataset, no_commit=False, allow_partial=False
        )

        self.co_1_prep_1.refresh_from_db()
        self.assertEqual(self.co_1_prep_1.text1, "Edited by batch edit")


    def _make_plant_tree(self):
        plant_tree = get_table("Taxontreedef").objects.create(
            name="Plant ttd", discipline=self.discipline
        )
        plant_tree.treedefitems.create(name="Taxonomy Root", rankid=0)
        plant_tree.treedefitems.create(name="Kingdom", rankid=10)
        plant_tree.treedefitems.create(name="Genus", rankid=180)
        plant_tree.treedefitems.create(name="Species", rankid=220)
        plant_tree.treedefitems.create(name="Variety", rankid=240)
        return plant_tree

    def _tree_ranks_for_genus_query(self, treedefsfilter):
        query_fields = fields_from_json(
            [
                {
                    "tablelist": "1",
                    "stringid": "1.collectionobject.catalogNumber",
                    "fieldname": "catalogNumber",
                    "isrelfld": False,
                    "sorttype": 0,
                    "position": 0,
                    "isdisplay": True,
                    "operstart": 8,
                    "startvalue": "",
                    "isnot": False,
                },
                {
                    "tablelist": "1,9-determinations,4",
                    "stringid": "1,9-determinations,4.taxon.Genus",
                    "fieldname": "Genus",
                    "isrelfld": False,
                    "sorttype": 0,
                    "position": 1,
                    "isdisplay": True,
                    "operstart": 8,
                    "startvalue": "",
                    "isnot": False,
                },
            ]
        )
        get_table("Determination").objects.create(
            collectionobject=self.co_1, remarks="A determination"
        )
        props = self._build_props(query_fields, "Collectionobject")
        props["treedefsfilter"] = treedefsfilter

        (headers, rows, packs, plan_json, visual_order) = run_batch_edit_query(props)

        found = set()

        def collect(node):
            if isinstance(node, dict):
                for rank_key in node.get("treeRecord", {}).get("ranks", {}):
                    tree_name, rank_name = rank_key.split(RANK_KEY_DELIMITER)[:2]
                    found.add((tree_name, rank_name))
                for value in node.values():
                    collect(value)
            elif isinstance(node, list):
                for value in node:
                    collect(value)

        collect(plan_json)
        return found

    def _default_tree_ranks(self):
        return {
            (self.taxontreedef.name, rank)
            for rank in ["Genus", "Subgenus", "Species", "Subspecies"]
        }

    def _plant_tree_ranks(self):
        return {("Plant ttd", rank) for rank in ["Genus", "Species", "Variety"]}

    def test_only_the_selected_trees_ranks_are_added(self):
        plant_tree = self._make_plant_tree()

        ranks = self._tree_ranks_for_genus_query({"taxon": [plant_tree.id]})

        self.assertEqual(ranks, self._plant_tree_ranks())

    def test_every_selected_trees_ranks_are_added(self):
        plant_tree = self._make_plant_tree()

        ranks = self._tree_ranks_for_genus_query(
            {"taxon": [self.taxontreedef.id, plant_tree.id]}
        )

        self.assertEqual(ranks, self._default_tree_ranks() | self._plant_tree_ranks())

    def test_no_trees_selected_adds_every_tree(self):
        self._make_plant_tree()

        ranks = self._tree_ranks_for_genus_query({})

        self.assertEqual(ranks, self._default_tree_ranks() | self._plant_tree_ranks())

    def enforce_in_log(
        self,
        record_id,
        table,
        audit_code: Literal["INSERT"] | Literal["UPDATE"] | Literal["REMOVE"],
    ):
        entries = lookup_in_auditlog(table, record_id)
        self.assertEqual(1, entries.count())
        entry = entries.first()
        self.assertEqual(entry.action, getattr(auditcodes, audit_code))

    def make_query_fields(self, base_table, query_paths):
        added = [(base_table, *path) for path in query_paths]

        query_fields = [
            self.make_query(QueryFieldSpec.from_path(path), 0) for path in added
        ]

        return base_table, query_fields

    def query_to_results(self, base_table, query_fields):
        props = self._build_props(query_fields, base_table)

        (headers, rows, packs, plan_json, _) = run_batch_edit_query(props)

        plan = parse_plan(plan_json)

        regularized_rows = regularize_rows(len(headers), rows)

        return (headers, regularized_rows, packs, plan)

    def test_to_one_cloned(self):
        query_paths = [
            ["catalognumber"],
            ["integer1"],
            ["collectingevent", "stationfieldnumber"],
        ]
        added = [("Collectionobject", *path) for path in query_paths]

        query_fields = [
            self.make_query(QueryFieldSpec.from_path(path), 0) for path in added
        ]

        props = self._build_props(query_fields, "Collectionobject")

        (headers, rows, pack, plan_json, _) = run_batch_edit_query(props)

        validate(plan_json, schema)
        plan = parse_plan(plan_json)

        regularized_rows = regularize_rows(len(headers), rows)

        dicted = [dict(zip(headers, row)) for row in regularized_rows]

        data = [
            {
                "CollectionObject catalogNumber": "7924".zfill(9),
                "CollectionObject integer1": "",
                "CollectingEvent stationFieldNumber": "test_sfn_4",
            },
            {
                "CollectionObject catalogNumber": "102".zfill(9),
                "CollectionObject integer1": "",
                "CollectingEvent stationFieldNumber": "test_sfn_1",
            },
            {
                "CollectionObject catalogNumber": "1122".zfill(9),
                "CollectionObject integer1": "",
                "CollectingEvent stationFieldNumber": "test_sfn_2",
            },
        ]

        results = do_upload(
            self.collection, data, plan, self.agent.id, batch_edit_packs=pack
        )

        list([self.enforcer(result) for result in results[1:]])

        self.assertIsInstance(results[0].record_result, NoChange)
        self.assertIsInstance(
            results[0].toOne["collectingevent"].record_result, Uploaded
        )

        ce_created_id = results[0].toOne["collectingevent"].record_result.get_id()
        ce_created = Collectingevent.objects.get(id=ce_created_id)

        self.assertEqual(ce_created.remarks, self.ce_1.remarks)
        self.assertNotEqual(
            ce_created.collectingeventattribute_id,
            self.ce_1.collectingeventattribute_id,
        )

        self.assertEqual(
            ce_created.collectingeventattribute.integer1, self.cea_1.integer1
        )

        self.enforce_in_log(ce_created_id, "collectingevent", "INSERT")
        self.enforce_in_log(
            ce_created.collectingeventattribute.id, "collectingeventattribute", "INSERT"
        )

    def _run_matching_test(self, auditor_props: AuditorProps):
        co_4 = Collectionobject.objects.create(
            catalognumber="1000".zfill(9), collection=self.collection
        )
        co_5 = Collectionobject.objects.create(
            catalognumber="1024".zfill(9), collection=self.collection
        )

        query_paths = [
            ["catalognumber"],
            ["cataloger", "firstname"],
            ["cataloger", "lastname"],
        ]

        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )

        dicted = [dict(zip(headers, row)) for row in rows]

        data = [
            {
                "CollectionObject catalogNumber": "7924".zfill(9),
                "Agent firstName": "John",
                "Agent lastName": "Doe",
            },
            {
                "CollectionObject catalogNumber": "102".zfill(9),
                "Agent firstName": "John",
                "Agent lastName": "Doe",
            },
            {
                "CollectionObject catalogNumber": "1122".zfill(9),
                "Agent firstName": "John",
                "Agent lastName": "Doe",
            },  # This won't be matched in-case of non-defer to the first agent, because of differing agent types
            {
                "CollectionObject catalogNumber": "1000".zfill(9),
                "Agent firstName": "NewAgent",
                "Agent lastName": "",
            },
            {
                "CollectionObject catalogNumber": "1024".zfill(9),
                "Agent firstName": "NewAgent",
                "Agent lastName": "",
            },
        ]

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
            auditor_props=auditor_props,
        )
        return results

    def test_matching_without_defer(self):

        results = self._run_matching_test(make_defer(match=False, null=False))

        list([self.enforcer(result) for result in results[:2]])

        self.assertIsInstance(results[2].record_result, NoChange)
        cataloger_0 = results[2].toOne["cataloger"].record_result
        self.assertIsInstance(cataloger_0, MatchedAndChanged)

        self.assertIsInstance(results[-2].record_result, NoChange)
        cataloger_1 = results[-2].toOne["cataloger"].record_result
        self.assertIsInstance(cataloger_1, Uploaded)

        self.assertIsInstance(results[-1].record_result, NoChange)
        cataloger_2 = results[-1].toOne["cataloger"].record_result
        self.assertIsInstance(cataloger_2, MatchedAndChanged)

        self.assertEqual(cataloger_0.get_id(), self.test_agent_4.id)
        self.assertEqual(cataloger_2.get_id(), cataloger_1.get_id())

    def test_matching_with_defer(self):

        auditor_props = make_defer(
            match=True, null=True
        )  # null doesn't matter, can be true or false

        results = self._run_matching_test(auditor_props)

        list([self.enforcer(result) for result in results[:2]])

        self.assertIsInstance(results[2].record_result, PropagatedFailure)
        cataloger_0 = results[2].toOne["cataloger"].record_result
        self.assertIsInstance(cataloger_0, MatchedMultiple)

        self.assertIsInstance(results[-2].record_result, NoChange)
        cataloger_1 = results[-2].toOne["cataloger"].record_result
        self.assertIsInstance(cataloger_1, Uploaded)

        self.assertIsInstance(results[-1].record_result, NoChange)
        cataloger_2 = results[-1].toOne["cataloger"].record_result
        self.assertIsInstance(cataloger_2, MatchedAndChanged)

        self.assertTrue(
            self.test_agent_1.id in cataloger_0.ids
            and self.test_agent_4.id in cataloger_0.ids
        )
        self.assertEqual(cataloger_2.get_id(), cataloger_1.get_id())

    def test_update_to_many_without_defer(self):

        auditor_props = make_defer(
            # These reulsts below should how true for all these cases
            match=False,
            null=False,
        )

        query_paths = [
            ["integer1"],
            ["cataloger", "firstname"],
            ["cataloger", "lastname"],
            ["preparations", "countamt"],
            ["preparations", "text1"],
            ["preparations", "preptype", "name"],
            ["preparations", "preptype", "isloanable"],
        ]

        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )

        dicted = [dict(zip(headers, row)) for row in rows]

        # original_data = [
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Agent lastName': 'Doe', 'Preparation countAmt': '20', 'Preparation text1': 'Value for preparation', 'PrepType name': 'testPrepType', 'PrepType isLoanable': 'False', 'Preparation countAmt #2': '5', 'Preparation text1 #2': 'Second value for preparation', 'PrepType name #2': 'testPrepType', 'PrepType isLoanable #2': 'False', 'Preparation countAmt #3': '88', 'Preparation text1 #3': 'Third value for preparation', 'PrepType name #3': 'testPrepType', 'PrepType isLoanable #3': 'False'},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Agent lastName': 'Doe', 'Preparation countAmt': '89', 'Preparation text1': 'Value for preparation for second CO', 'PrepType name': 'testPrepType', 'PrepType isLoanable': 'False', 'Preparation countAmt #2': '27', 'Preparation text1 #2': '', 'PrepType name #2': 'testPrepType', 'PrepType isLoanable #2': 'False', 'Preparation countAmt #3': '', 'Preparation text1 #3': '', 'PrepType name #3': '', 'PrepType isLoanable #3': ''},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'Jame', 'Agent lastName': '', 'Preparation countAmt': '', 'Preparation text1': 'Needs to be deleted', 'PrepType name': 'testPrepType', 'PrepType isLoanable': 'False', 'Preparation countAmt #2': '', 'Preparation text1 #2': '', 'PrepType name #2': '', 'PrepType isLoanable #2': '', 'Preparation countAmt #3': '', 'Preparation text1 #3': '', 'PrepType name #3': '', 'PrepType isLoanable #3': ''}
        # ]

        data = [
            {
                "CollectionObject integer1": "8982",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Preparation countAmt": "20",
                "Preparation text1": "Changed Value for preparation",
                "PrepType name": "AnotherPrepType",
                "PrepType isLoanable": "False",
                "Preparation countAmt #2": "2",
                "Preparation text1 #2": "",
                "PrepType name #2": "testPrepType",
                "PrepType isLoanable #2": "False",
                "Preparation countAmt #3": "1001",
                "Preparation text1 #3": "Changed Value",
                "PrepType name #3": "testPrepType",
                "PrepType isLoanable #3": "False",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Preparation countAmt": "",
                "Preparation text1": "",
                "PrepType name": "testPrepType",
                "PrepType isLoanable": "False",
                "Preparation countAmt #2": "27",
                "Preparation text1 #2": "",
                "PrepType name #2": "testPrepType",
                "PrepType isLoanable #2": "False",
                "Preparation countAmt #3": "",
                "Preparation text1 #3": "",
                "PrepType name #3": "",
                "PrepType isLoanable #3": "",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "Jame",
                "Agent lastName": "",
                "Preparation countAmt": "",
                "Preparation text1": "",
                "PrepType name": "",
                "PrepType isLoanable": "",
                "Preparation countAmt #2": "788",
                "Preparation text1 #2": "Created using batch-edit",
                "PrepType name #2": "AnotherPrepType",
                "PrepType isLoanable #2": "False",
                "Preparation countAmt #3": "80112",
                "Preparation text1 #3": "Another prep created via batch-edit",
                "PrepType name #3": "testPrepType",
                "PrepType isLoanable #3": "False",
            },
        ]

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
            auditor_props=auditor_props,
        )

        result_map = {}

        def wrap_is_instance(result, instance):
            self.assertIsInstance(result, instance)
            is_success = isinstance(result.get_id(), int)
            if is_success:
                result_map[instance] = [
                    *result_map.get(instance, []),
                    (result.info.tableName, result.get_id()),
                ]

        wrap_is_instance(results[0].record_result, Updated)
        self.assertEqual(
            ["CollectionObject integer1"], results[0].record_result.info.columns
        )

        self.assertIsInstance(results[0].toOne["cataloger"].record_result, Matched)

        co_1_prep_1 = results[0].toMany["preparations"][0]

        wrap_is_instance(co_1_prep_1.record_result, Updated)
        self.assertEqual(["Preparation text1"], co_1_prep_1.record_result.info.columns)

        self.assertIsInstance(co_1_prep_1.toOne["preptype"].record_result, Uploaded)

        co_1_prep_2 = results[0].toMany["preparations"][1]
        wrap_is_instance(co_1_prep_2.record_result, Updated)
        self.assertCountEqual(
            co_1_prep_2.record_result.info.columns,
            ["Preparation text1 #2", "Preparation countAmt #2"],
        )
        self.assertIsInstance(co_1_prep_2.toOne["preptype"].record_result, Matched)

        co_1_prep_3 = results[0].toMany["preparations"][2]
        wrap_is_instance(co_1_prep_3.record_result, Updated)
        self.assertCountEqual(
            co_1_prep_3.record_result.info.columns,
            ["Preparation text1 #3", "Preparation countAmt #3"],
        )
        self.assertIsInstance(co_1_prep_3.toOne["preptype"].record_result, Matched)

        self.assertEqual(
            co_1_prep_3.toOne["preptype"].record_result.get_id(), self.preptype.id
        )
        self.assertEqual(
            co_1_prep_2.toOne["preptype"].record_result.get_id(), self.preptype.id
        )

        self.assertIsInstance(results[1].record_result, NoChange)
        self.assertIsInstance(results[1].toOne["cataloger"].record_result, Matched)

        wrap_is_instance(results[1].toMany["preparations"][0].record_result, Updated)
        self.assertCountEqual(
            results[1].toMany["preparations"][0].record_result.info.columns,
            ["Preparation countAmt", "Preparation text1"],
        )

        self.assertIsInstance(
            results[1].toMany["preparations"][1].record_result, NoChange
        )

        self.assertIsInstance(
            results[1].toMany["preparations"][2].record_result, NullRecord
        )

        self.assertIsInstance(results[2].record_result, NoChange)

        co_3_preps = results[2].toMany["preparations"]

        wrap_is_instance(co_3_preps[0].record_result, Deleted)

        wrap_is_instance(co_3_preps[1].record_result, Uploaded)
        wrap_is_instance(co_3_preps[2].record_result, Uploaded)

        self.assertIsInstance(co_3_preps[1].toOne["preptype"].record_result, Matched)
        self.assertEqual(
            co_3_preps[1].toOne["preptype"].record_result.get_id(),
            co_1_prep_1.toOne["preptype"].record_result.get_id(),
        )

        self.assertEqual(
            co_3_preps[2].toOne["preptype"].record_result.get_id(), self.preptype.id
        )
        self.assertFalse(
            Preparation.objects.filter(
                id=results[2].toMany["preparations"][0].record_result.get_id()
            ).exists()
        )

        [
            self.enforce_in_log(
                result_id,
                table,
                (
                    "INSERT"
                    if _type == Uploaded
                    else ("REMOVE" if _type == Deleted else "UPDATE")
                ),
            )
            for (_type, results) in result_map.items()
            for (table, result_id) in results
        ]

    def _run_with_defer(self):
        query_paths = [
            ["integer1"],
            ["cataloger", "firstname"],
            ["preparations", "countAmt"],
        ]
        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )
        data = [
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Preparation countAmt": "",
                "Preparation countAmt #2": "",
                "Preparation countAmt #3": "",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Preparation countAmt": "",
                "Preparation countAmt #2": "",
                "Preparation countAmt #3": "",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "Jame",
                "Preparation countAmt": "",
                "Preparation countAmt #2": "",
                "Preparation countAmt #3": "",
            },
        ]
        return (headers, data, pack, plan)

    def test_update_to_many_with_defer(self):

        (headers, data, pack, plan) = self._run_with_defer()

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
            auditor_props=make_defer(match=True, null=False),
        )

        self.assertIsInstance(
            results[0].toMany["preparations"][0].record_result, Updated
        )
        self.assertIsInstance(
            results[0].toMany["preparations"][1].record_result, Updated
        )
        self.assertIsInstance(
            results[0].toMany["preparations"][2].record_result, Updated
        )

        self.assertIsInstance(
            results[1].toMany["preparations"][0].record_result, Updated
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][1].record_result, Updated
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][2].record_result, NullRecord
        )

        self.assertIsInstance(
            results[2].toMany["preparations"][0].record_result, NoChange
        )
        self.assertIsInstance(
            results[2].toMany["preparations"][1].record_result, NullRecord
        )
        self.assertIsInstance(
            results[2].toMany["preparations"][2].record_result, NullRecord
        )

        (headers, data, pack, plan) = self._run_with_defer()

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
            auditor_props=make_defer(match=False, null=True),
        )

        self.assertIsInstance(
            results[0].toMany["preparations"][0].record_result, Deleted
        )
        self.assertIsInstance(
            results[0].toMany["preparations"][1].record_result, Deleted
        )
        self.assertIsInstance(
            results[0].toMany["preparations"][2].record_result, Deleted
        )

        self.assertIsInstance(
            results[1].toMany["preparations"][0].record_result, Deleted
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][1].record_result, Deleted
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][2].record_result, NullRecord
        )

        self.assertIsInstance(
            results[2].toMany["preparations"][0].record_result, Deleted
        )
        self.assertIsInstance(
            results[2].toMany["preparations"][1].record_result, NullRecord
        )
        self.assertIsInstance(
            results[2].toMany["preparations"][2].record_result, NullRecord
        )

        # original_data = [
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Preparation countAmt': '20', 'Preparation countAmt #2': '5', 'Preparation countAmt #3': '88'},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Preparation countAmt': '89', 'Preparation countAmt #2': '27', 'Preparation countAmt #3': ''},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'Jame', 'Preparation countAmt': '', 'Preparation countAmt #2': '', 'Preparation countAmt #3': ''}
        #     ]

    def test_bidirectional_to_many(self):
        self._update(self.test_agent_1, {"remarks": "changed for dup testing"})
        self.co_4 = Collectionobject.objects.create(
            catalognumber="84".zfill(9),
            cataloger=self.test_agent_2,
            remarks="test_field",
            collectingevent=self.ce_2,
            collection=self.collection,
        )
        agt_1_add_1 = Address.objects.create(
            address="testaddress1", agent=self.test_agent_1
        )
        agt_1_add_2 = Address.objects.create(
            address="testaddress2", agent=self.test_agent_1
        )

        agt_1_spec_1 = Agentspecialty.objects.create(
            specialtyname="specialty1", agent=self.test_agent_1
        )
        agt_1_spec_2 = Agentspecialty.objects.create(
            specialtyname="specialty2", agent=self.test_agent_1
        )

        query_paths = [
            ["integer1"],
            ["cataloger", "firstname"],
            ["cataloger", "lastname"],
            ["cataloger", "addresses", "address"],
            ["cataloger", "agenttype"],
            ["preparations", "countamt"],
            ["preparations", "text1"],
            ["preparations", "preptype", "name"],
        ]

        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )

        dicted = [dict(zip(headers, row)) for row in rows]

        # original_data = [
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Agent lastName': 'Doe', 'Agent agentType': 'Organization', 'Address address': 'testaddress1', 'Address address #2': 'testaddress2', 'Preparation countAmt': '20', 'Preparation text1': 'Value for preparation', 'PrepType name': 'testPrepType', 'Preparation countAmt #2': '5', 'Preparation text1 #2': 'Second value for preparation', 'PrepType name #2': 'testPrepType', 'Preparation countAmt #3': '88', 'Preparation text1 #3': 'Third value for preparation', 'PrepType name #3': 'testPrepType'},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Agent lastName': 'Doe', 'Agent agentType': 'Organization', 'Address address': 'testaddress1', 'Address address #2': 'testaddress2', 'Preparation countAmt': '89', 'Preparation text1': 'Value for preparation for second CO', 'PrepType name': 'testPrepType', 'Preparation countAmt #2': '27', 'Preparation text1 #2': '', 'PrepType name #2': 'testPrepType', 'Preparation countAmt #3': '', 'Preparation text1 #3': '', 'PrepType name #3': ''},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'Jame', 'Agent lastName': '', 'Agent agentType': 'Person', 'Address address': '', 'Address address #2': '', 'Preparation countAmt': '', 'Preparation text1': 'Needs to be deleted', 'PrepType name': 'testPrepType', 'Preparation countAmt #2': '', 'Preparation text1 #2': '', 'PrepType name #2': '', 'Preparation countAmt #3': '', 'Preparation text1 #3': '', 'PrepType name #3': ''},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'Jame', 'Agent lastName': '', 'Agent agentType': 'Person', 'Address address': '', 'Address address #2': '', 'Preparation countAmt': '', 'Preparation text1': '', 'PrepType name': '', 'Preparation countAmt #2': '', 'Preparation text1 #2': '', 'PrepType name #2': '', 'Preparation countAmt #3': '', 'Preparation text1 #3': '', 'PrepType name #3': ''}
        #     ]

        data = [
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Agent lastName": "Dew",
                "Agent agentType": "Organization",
                "Address address": "testaddress1 changed",
                "Address address #2": "testaddress2",
                "Preparation countAmt": "288",
                "Preparation text1": "Value for preparation",
                "PrepType name": "testPrepType",
                "Preparation countAmt #2": "5",
                "Preparation text1 #2": "Second value for preparation",
                "PrepType name #2": "testPrepType",
                "Preparation countAmt #3": "88",
                "Preparation text1 #3": "Third value for preparation",
                "PrepType name #3": "testPrepType",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Agent lastName": "Dew",
                "Agent agentType": "Organization",
                "Address address": "testaddress1 changed",
                "Address address #2": "testaddress2",
                "Preparation countAmt": "892",
                "Preparation text1": "Value for preparation for second CO",
                "PrepType name": "testPrepType",
                "Preparation countAmt #2": "27",
                "Preparation text1 #2": "",
                "PrepType name #2": "testPrepType",
                "Preparation countAmt #3": "",
                "Preparation text1 #3": "",
                "PrepType name #3": "",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "",
                "Agent lastName": "",
                "Agent agentType": "",
                "Address address": "",
                "Address address #2": "",
                "Preparation countAmt": "",
                "Preparation text1": "Needs to be deleted",
                "PrepType name": "testPrepType",
                "Preparation countAmt #2": "",
                "Preparation text1 #2": "",
                "PrepType name #2": "",
                "Preparation countAmt #3": "",
                "Preparation text1 #3": "",
                "PrepType name #3": "",
            },
        ]

        results = do_upload(
            self.collection, data, plan, self.agent.id, batch_edit_packs=pack
        )
        self.assertIsInstance(results[0].record_result, NoChange)
        self.assertIsInstance(results[0].toOne["cataloger"].record_result, Uploaded)
        [
            self.enforcer(record_result, [Uploaded])
            for record_result in results[0].toOne["cataloger"].toMany["addresses"]
        ]
        self.assertIsInstance(
            results[0].toMany["preparations"][0].record_result, Updated
        )
        self.assertCountEqual(
            results[0].toMany["preparations"][0].record_result.info.columns,
            ["Preparation countAmt"],
        )
        [
            self.enforcer(record_result, [NoChange])
            for record_result in results[0].toMany["preparations"][1:]
        ]

        self.co_1.refresh_from_db()
        self.assertEqual(
            self.co_1.cataloger_id, results[0].toOne["cataloger"].record_result.get_id()
        )
        cataloger_created = self.co_1.cataloger

        # All assertions below check if clone was correct

        self.assertEqual(
            cataloger_created.addresses.all().count(),
            self.test_agent_1.addresses.all().count(),
        )
        self.assertEqual(
            cataloger_created.agentspecialties.all().count(),
            self.test_agent_1.agentspecialties.all().count(),
        )
        self.assertEqual(
            cataloger_created.addresses.all()
            .filter(address="testaddress1 changed")
            .count(),
            1,
        )
        self.assertEqual(
            cataloger_created.addresses.all().filter(address="testaddress2").count(), 1
        )
        self.assertEqual(
            cataloger_created.agentspecialties.all()
            .filter(specialtyname="specialty1")
            .count(),
            1,
        )
        self.assertEqual(
            cataloger_created.agentspecialties.all()
            .filter(specialtyname="specialty2")
            .count(),
            1,
        )
        self.assertEqual(cataloger_created.remarks, self.test_agent_1.remarks)

        self.assertIsInstance(results[1].record_result, NoChange)
        self.assertIsInstance(
            results[1].toOne["cataloger"].record_result, MatchedAndChanged
        )
        self.assertEqual(
            results[1].toOne["cataloger"].record_result.get_id(), cataloger_created.id
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][0].record_result, Updated
        )
        self.assertCountEqual(
            results[1].toMany["preparations"][0].record_result.info.columns,
            ["Preparation countAmt"],
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][1].record_result, NoChange
        )
        self.assertIsInstance(
            results[1].toMany["preparations"][2].record_result, NullRecord
        )

        self.assertIsInstance(results[2].record_result, NoChange)
        self.assertIsInstance(results[2].toOne["cataloger"].record_result, NullRecord)

        self.assertIsInstance(
            results[2].toMany["preparations"][0].record_result, NoChange
        )
        self.assertIsInstance(
            results[2].toMany["preparations"][1].record_result, NullRecord
        )
        self.assertIsInstance(
            results[2].toMany["preparations"][2].record_result, NullRecord
        )

        # Make sure stuff was audited (creating clone is audited)
        [
            self.enforce_in_log(record.pk, "address", "INSERT")
            for record in cataloger_created.addresses.all()
        ]
        [
            self.enforce_in_log(record.pk, "agentspecialty", "INSERT")
            for record in cataloger_created.agentspecialties.all()
        ]
        self.enforce_in_log(cataloger_created.pk, "agent", "INSERT")

        self.enforce_in_log(
            results[1].toMany["preparations"][0].record_result.get_id(),
            "preparation",
            "UPDATE",
        )
        self.enforce_in_log(
            results[0].toMany["preparations"][0].record_result.get_id(),
            "preparation",
            "UPDATE",
        )

    def test_to_many_match_is_possible(self):

        agt_1_add_1 = Address.objects.create(
            address="testaddress1", agent=self.test_agent_1
        )
        agt_1_add_2 = Address.objects.create(
            address="testaddress2", agent=self.test_agent_1
        )

        agt_2_add_1 = Address.objects.create(
            address="testaddress4", agent=self.test_agent_2
        )
        agt_2_add_2 = Address.objects.create(
            address="testaddress5", agent=self.test_agent_2
        )

        query_paths = [
            ["integer1"],
            ["cataloger", "firstname"],
            ["cataloger", "lastname"],
            ["cataloger", "addresses", "address"],
            ["cataloger", "agenttype"],
        ]

        (headers, rows, pack, plan) = self.query_to_results(
            *self.make_query_fields("collectionobject", query_paths)
        )

        dicted = [dict(zip(headers, row)) for row in rows]

        # original_data = [
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Agent lastName': 'Doe', 'Agent agentType': 'Organization', 'Address address': 'testaddress1', 'Address address #2': 'testaddress2'},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'John', 'Agent lastName': 'Doe', 'Agent agentType': 'Organization', 'Address address': 'testaddress1', 'Address address #2': 'testaddress2'},
        #     {'CollectionObject integer1': '', 'Agent firstName': 'Jame', 'Agent lastName': '', 'Agent agentType': 'Person', 'Address address': 'testaddress4', 'Address address #2': 'testaddress5'}
        #     ]

        # Here is a (now resolved) bug below. We need to remove the reverse relationship in predicates for this to match, no way around that.
        # Otherwise, it'd be impossible to match third agent to first (agent on row1 and row2 are same), in deferForMatch=False

        data = [
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Agent agentType": "Organization",
                "Address address": "testaddress1",
                "Address address #2": "testaddress2",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Agent agentType": "Organization",
                "Address address": "testaddress1",
                "Address address #2": "testaddress2",
            },
            {
                "CollectionObject integer1": "",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Agent agentType": "Organization",
                "Address address": "testaddress1",
                "Address address #2": "testaddress2",
            },
        ]

        auditor_props = make_defer(match=False, null=True)

        results = do_upload(
            self.collection,
            data,
            plan,
            self.agent.id,
            batch_edit_packs=pack,
            auditor_props=auditor_props,
        )

        list([self.enforcer(record) for record in results[:2]])

        self.assertIsInstance(
            results[2].toOne["cataloger"].record_result, MatchedAndChanged
        )
        self.assertEqual(
            results[2].toOne["cataloger"].record_result.get_id(), self.test_agent_1.id
        )

    def batch_edit_filtering(self, filtering=False):

        self._update(self.test_agent_1, {"integer1": 20})
        self._update(self.test_agent_2, {"integer1": 21})
        self._update(self.test_agent_3, {"integer1": 20})

        self.ce_3 = Collectingevent.objects.create(
            stationfieldnumber="3",
            discipline=self.discipline,
        )

        self.ce_4 = Collectingevent.objects.create(
            stationfieldnumber="4",
            discipline=self.discipline,
        )

        ce_1_coll_1 = Collector.objects.create(
            collectingevent=self.ce_1,
            agent=self.test_agent_1,
            remarks="coll_1",
            division=self.test_agent_1.division,
        )
        ce_1_coll_2 = Collector.objects.create(
            collectingevent=self.ce_1,
            agent=self.test_agent_2,
            remarks="coll_2",
            division=self.test_agent_2.division,
        )
        ce_1_coll_3 = Collector.objects.create(
            collectingevent=self.ce_1,
            agent=self.test_agent_3,
            remarks="coll_1",
            division=self.test_agent_3.division,
        )

        ce_2_coll_1 = Collector.objects.create(
            collectingevent=self.ce_2,
            agent=self.test_agent_1,
            remarks="coll_1",
            division=self.test_agent_1.division,
        )
        ce_2_coll_2 = Collector.objects.create(
            collectingevent=self.ce_2,
            agent=self.test_agent_2,
            division=self.test_agent_2.division,
        )
        ce_2_coll_3 = Collector.objects.create(
            collectingevent=self.ce_2,
            agent=self.test_agent_3,
            division=self.test_agent_3.division,
        )

        ce_3_coll_1 = Collector.objects.create(
            collectingevent=self.ce_3,
            agent=self.test_agent_1,
            division=self.test_agent_1.division,
        )
        ce_3_coll_2 = Collector.objects.create(
            collectingevent=self.ce_3,
            agent=self.test_agent_2,
            remarks="coll_1",
            division=self.test_agent_2.division,
        )
        ce_3_coll_3 = Collector.objects.create(
            collectingevent=self.ce_3,
            agent=self.test_agent_3,
            division=self.test_agent_3.division,
        )

        ce_4_coll_1 = Collector.objects.create(
            collectingevent=self.ce_4,
            agent=self.test_agent_1,
            division=self.test_agent_1.division,
        )
        ce_4_coll_2 = Collector.objects.create(
            collectingevent=self.ce_4,
            agent=self.test_agent_2,
            division=self.test_agent_2.division,
        )
        ce_4_coll_3 = Collector.objects.create(
            collectingevent=self.ce_4,
            agent=self.test_agent_3,
            remarks="coll_1",
            division=self.test_agent_3.division,
        )

        query_fields = [
            {
                "tablelist": "10",
                "stringid": "10.collectingevent.text4",
                "fieldname": "text4",
                "isrelfld": False,
                "sorttype": 0,
                "position": 0,
                "isdisplay": True,
                "operstart": 8,
                "startvalue": "",
                "isnot": False,
            },
            {
                "tablelist": "10,30-collectors,5",
                "stringid": "10,30-collectors,5.agent.firstName",
                "fieldname": "firstName",
                "isrelfld": False,
                "sorttype": 0,
                "position": 1,
                "isdisplay": True,
                "operstart": 8,
                "startvalue": "",
                "isnot": False,
            },
            {
                "tablelist": "10,30-collectors,5",
                "stringid": "10,30-collectors,5.agent.lastName",
                "fieldname": "lastName",
                "isrelfld": False,
                "sorttype": 0,
                "position": 2,
                "isdisplay": True,
                "operstart": 8,
                "startvalue": "",
                "isnot": False,
            },
            {
                "tablelist": "10,30-collectors",
                "stringid": "10,30-collectors.collector.remarks",
                "fieldname": "remarks",
                "isrelfld": False,
                "sorttype": 0,
                "position": 3,
                "isdisplay": True,
                "operstart": 1 if filtering else 8,
                "startvalue": "coll_1",
                "isnot": False,
            },
        ]

        return self.query_to_results("collectingevent", fields_from_json(query_fields))

    def test_batch_edit_no_filtering(self):
        (headers, rows, pack, plan) = self.batch_edit_filtering()

        rows = [dict(zip(headers, row)) for row in rows]

        data = [
            {
                "CollectingEvent text4": "",
                "Collector remarks": "coll_1",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Collector remarks #2": "coll_2",
                "Agent firstName #2": "Jame",
                "Agent lastName #2": "",
                "Collector remarks #3": "coll_1",
                "Agent firstName #3": "Jame",
                "Agent lastName #3": "Blo",
            },
            {
                "CollectingEvent text4": "",
                "Collector remarks": "coll_1",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Collector remarks #2": "",
                "Agent firstName #2": "Jame",
                "Agent lastName #2": "",
                "Collector remarks #3": "",
                "Agent firstName #3": "Jame",
                "Agent lastName #3": "Blo",
            },
            {
                "CollectingEvent text4": "",
                "Collector remarks": "",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Collector remarks #2": "coll_1",
                "Agent firstName #2": "Jame",
                "Agent lastName #2": "",
                "Collector remarks #3": "",
                "Agent firstName #3": "Jame",
                "Agent lastName #3": "Blo",
            },
            {
                "CollectingEvent text4": "",
                "Collector remarks": "",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Collector remarks #2": "",
                "Agent firstName #2": "Jame",
                "Agent lastName #2": "",
                "Collector remarks #3": "coll_1",
                "Agent firstName #3": "Jame",
                "Agent lastName #3": "Blo",
            },
        ]

        results = do_upload(
            self.collection, rows, plan, self.agent.id, batch_edit_packs=pack
        )

        list([self.enforcer(result) for result in results])

    def test_batch_edit_filtering(self):
        (headers, rows, pack, plan) = self.batch_edit_filtering(True)

        rows = [dict(zip(headers, row)) for row in rows]

        rows = [
            {
                "CollectingEvent text4": "",
                "Collector remarks": "coll_1",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Collector remarks #2": "Changes here are ignored",
                "Agent firstName #2": "",
                "Agent lastName #2": "",
                "Collector remarks #3": "This change is not ignored",
                "Agent firstName #3": "Jame",
                "Agent lastName #3": "Blo",
            },
            {
                "CollectingEvent text4": "",
                "Collector remarks": "coll_1",
                "Agent firstName": "John",
                "Agent lastName": "Doe",
                "Collector remarks #2": "This changee is also ignoreed",
                "Agent firstName #2": "",
                "Agent lastName #2": "",
                "Collector remarks #3": "",
                "Agent firstName #3": "And so is this one",
                "Agent lastName #3": "",
            },
            {
                "CollectingEvent text4": "This will be saved",
                "Collector remarks": "This will not be saved",
                "Agent firstName": "",
                "Agent lastName": "",
                "Collector remarks #2": "coll_1",
                "Agent firstName #2": "Jame",
                "Agent lastName #2": "",
                "Collector remarks #3": "",
                "Agent firstName #3": "",
                "Agent lastName #3": "change ignored",
            },
            {
                "CollectingEvent text4": "",
                "Collector remarks": "",
                "Agent firstName": "",
                "Agent lastName": "",
                "Collector remarks #2": "",
                "Agent firstName #2": "",
                "Agent lastName #2": "",
                "Collector remarks #3": "Change not ignored",
                "Agent firstName #3": "Jame",
                "Agent lastName #3": "Blo",
            },
        ]

        results = do_upload(
            self.collection, rows, plan, self.agent.id, batch_edit_packs=pack
        )

        self.assertIsInstance(results[0].record_result, NoChange)
        self.assertIsInstance(results[1].record_result, NoChange)
        self.assertIsInstance(results[2].record_result, Updated)
        self.assertEqual(
            results[2].record_result.info.columns, ["CollectingEvent text4"]
        )
        self.assertIsInstance(results[3].record_result, NoChange)

        self.assertIsInstance(
            results[0].toMany["collectors"][0].record_result, NoChange
        )
        self.assertIsInstance(
            results[0].toMany["collectors"][0].toOne["agent"].record_result, Matched
        )
        self.assertIsInstance(
            results[0].toMany["collectors"][1].record_result, NoChange
        )
        self.assertIsInstance(results[0].toMany["collectors"][2].record_result, Updated)
        self.assertIsInstance(
            results[0].toMany["collectors"][2].toOne["agent"].record_result, Matched
        )

        self.assertIsInstance(
            results[1].toMany["collectors"][0].record_result, NoChange
        )
        self.assertIsInstance(
            results[1].toMany["collectors"][0].toOne["agent"].record_result, Matched
        )
        self.assertIsInstance(
            results[1].toMany["collectors"][1].record_result, NoChange
        )
        self.assertIsInstance(
            results[1].toMany["collectors"][1].record_result, NoChange
        )

        self.assertIsInstance(
            results[2].toMany["collectors"][0].record_result, NoChange
        )
        self.assertIsInstance(
            results[2].toMany["collectors"][1].record_result, NoChange
        )
        self.assertIsInstance(
            results[2].toMany["collectors"][2].record_result, NoChange
        )

        self.assertIsInstance(
            results[3].toMany["collectors"][0].record_result, NoChange
        )
        self.assertIsInstance(
            results[3].toMany["collectors"][1].record_result, NoChange
        )
        self.assertIsInstance(results[3].toMany["collectors"][2].record_result, Updated)
