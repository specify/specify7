import json
from io import BytesIO
from unittest.mock import MagicMock, Mock, patch
from zipfile import ZipFile

from django.test import Client

from specifyweb.backend.stored_queries.tests.tests import SQLAlchemySetup

from .raw_query import get_simple_query


class TestExportWebPortal(SQLAlchemySetup):
    @patch.dict(
        "os.environ",
        ASSET_SERVER_URL="http://asset-server:8080/web_asset_store.xml",
        ASSET_SERVER_PUBLIC_URL="https://portal.test:8443/assets",
    )
    def test_export_uses_public_asset_url(self):
        from specifyweb.backend.stored_queries.web_portal_export import query_to_web_portal_zip

        output = BytesIO()
        query_to_web_portal_zip(
            session=Mock(),
            collection=self.collection,
            user=self.specifyuser,
            tableid=1,
            field_specs=[],
            path=output,
            captions=[],
            query_rows=iter(()),
            set_group_concat_max_len_fn=Mock(),
        )
        with ZipFile(output) as archive:
            config = json.loads(archive.read("PortalFiles/PortalInstanceSetting.json"))
        self.assertEqual(config["imageBaseUrl"], "https://portal.test:8443/assets")

    @patch.dict(
        "os.environ",
        ASSET_SERVER_PUBLIC_URL="",
        ASSET_SERVER_URL="https://assets.test/web_asset_store.xml",
    )
    def test_portal_falls_back_to_asset_server_url(self):
        from specifyweb.backend.stored_queries.web_portal_export import _build_portal_image_base_url

        self.assertEqual(_build_portal_image_base_url(), "https://assets.test")

    def test_clean_cell_preserves_literal_java_escape_sequences(self):
        from specifyweb.backend.stored_queries.web_portal_export import _clean_cell

        self.assertEqual(
            _clean_cell(r"literal \r, \b, \f and \\"),
            r"literal \\r, \\b, \\f and \\\\",
        )
        self.assertEqual(_clean_cell("line\nbreak\r"), "line break ")

    @patch("specifyweb.backend.stored_queries.views.Thread")
    def test_export(self, thread: Mock):
        c = Client()
        c.force_login(self.specifyuser)

        response = c.post(
            "/stored_query/exportwebportal/",
            get_simple_query(self.specifyuser),
            content_type="application/json",
        )

        self._assertStatusCodeEqual(response, 200)
        thread.assert_called_once()
        self.assertTrue(thread.return_value.daemon)
        thread.return_value.start.assert_called_once()
        self._assertContentEqual(response, "OK")

    @patch("specifyweb.backend.stored_queries.views.Thread")
    def test_invalid_selection_is_rejected_before_export(self, thread: Mock):
        c = Client()
        c.force_login(self.specifyuser)
        query = get_simple_query(self.specifyuser)
        query["selection"] = {"mode": "invalid", "ids": [1]}

        response = c.post(
            "/stored_query/exportwebportal/",
            query,
            content_type="application/json",
        )

        self._assertStatusCodeEqual(response, 400)
        thread.assert_not_called()

    def test_portal_attachment_map(self):
        from specifyweb.backend.stored_queries import web_portal_export

        class FakeAttachment:
            id = 5291
            attachmentlocation = "sp6896513492722436219.att.JPG"
            origfilename = "29432.JPG"
            title = "Figure 1"

        class FakeJoinRecord:
            collectionobject_id = 123
            attachment = FakeAttachment()

        class FakeJoinQuery:
            def select_related(self, *_args, **_kwargs):
                return [FakeJoinRecord()]

        class FakeJoinManager:
            def __init__(self):
                self.filter_kwargs = None

            def filter(self, **kwargs):
                self.filter_kwargs = kwargs
                return FakeJoinQuery()

        fake_join_manager = FakeJoinManager()
        fake_base_model = type("Collectionobject", (), {"_meta": MagicMock(app_label="specifyweb")})
        fake_table = MagicMock()
        fake_table.attachments_field = MagicMock()

        with patch.object(web_portal_export.datamodel, "get_table_by_id", return_value=fake_table), patch.object(
            web_portal_export, "get_model_by_table_id", return_value=fake_base_model
        ), patch.object(web_portal_export.apps, "get_model", return_value=type("Collectionobjectattachment", (), {"objects": fake_join_manager})):
            result = web_portal_export._portal_attachment_map(1, [123])

        self.assertEqual(
            fake_join_manager.filter_kwargs,
            {"collectionobject_id__in": [123], "attachment__ispublic": True},
        )
        self.assertEqual(
            result["123"],
            '[{AttachmentID:5291,AttachmentLocation:"sp6896513492722436219.att.JPG",Title:"Figure 1"}]',
        )
