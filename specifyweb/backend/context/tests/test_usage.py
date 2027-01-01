import json
import os
from unittest.mock import PropertyMock, patch
from uuid import UUID

from django.test import override_settings

from specifyweb.backend.context import usage
from specifyweb.specify.tests.test_api import ApiTests


@override_settings(VERSION="7.12.2", DATABASE_NAME="Demo_Fish-2$")
class TestUsage(ApiTests):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.specifyuser)
        self.client.cookies["collection"] = str(self.collection.id)
        self.enterContext(patch.dict(os.environ, STATS_URL="https://sp7-stats.specifycloud.org/capture"))
        self.https = self.enterContext(patch.object(usage, "HTTPSConnection"))
        self.connection = self.https.return_value
        self.connection.getresponse.return_value.__enter__.return_value.status = 202

    def post(self, counts, **headers):
        return self.client.post("/telemetry/v1/usage", counts, content_type="application/json",
                                HTTP_REFERER="https://private.invalid/?q=private", **headers)

    def test_only_tool_counts_go_to_the_new_collector(self):
        self.assertEqual(self.post({"statistics": 2}).status_code, 202)
        self.https.assert_called_once_with("statistics.specifycloud.org", timeout=2)
        args, kwargs = self.connection.request.call_args
        self.assertEqual(args, ("POST", "/v1/usage"))
        self.assertEqual(kwargs["headers"], {"Content-Type": "application/json"})
        payload = json.loads(kwargs["body"])
        self.assertEqual(UUID(payload.pop("delivery_id")).version, 4)
        self.assertEqual(payload, dict(schema=1, release="7.12.2", counters=[dict(key="statistics", count=2)]))

    def test_rejects_invalid_counters(self):
        for data in ({}, {"statistics": True}, {"statistics": 0}, {"statistics": 1001},
                     {"statistics": 1, "user": 1}, {"error_class": "TypeError"}, {"/query/123": 1}):
            self.assertEqual(self.post(data).status_code, 400)
        for key in ("record.view#table#private", "tree.view#table#agent", "statistics#table#locality",
                    "security.open#subpage#user/93", "security.open#subpage#user#table#agent"):
            self.assertEqual(self.post({key: 1}).status_code, 400)
        too_many = dict.fromkeys(sorted(k for k in usage._tools() if "#" not in k)[:33], 1)
        self.assertEqual(self.post(too_many).status_code, 400)
        self.https.assert_not_called()

    def preferences(self, scope, **choices):
        response = self.client.post(f"/context/{scope}_resource/", {
            "name": f"{scope.title()}Preferences", "mimetype": "application/json", "metadata": "",
            "data": json.dumps({"general": {"telemetry": choices}}),
        }, content_type="application/json")
        self.assertEqual(response.status_code, 201)

    def test_organization_details_default_on_with_browser_flag(self):
        def send(**headers):
            self.assertEqual(self.post({"statistics": 1}, **headers).status_code, 202)
            return json.loads(self.connection.request.call_args.kwargs["body"]).get("organization")

        flag = {"HTTP_X_SPECIFY_ORGANIZATION": "1"}
        self.assertIsNone(send())
        names = {
            "institution": self.institution.name, "division": self.division.name,
            "discipline": self.discipline.name, "discipline_type": self.discipline.type,
            "collection": self.collection.collectionname,
        }
        self.assertEqual(send(**flag), dict(names, database="Demo_Fish-2$"))
        with self.settings(DATABASE_NAME="x" * 64):
            self.assertEqual(send(**flag), dict(names, database="x" * 64))
        for invalid in (None, "", "x" * 65, "db/record", "db\n", "db@example.org"):
            with self.subTest(database=invalid), self.settings(DATABASE_NAME=invalid):
                self.assertEqual(send(**flag), names)
        for forged in ({"institution": "fake"}, {"database": "fake"}):
            self.assertEqual(self.post({"organization": forged}, **flag).status_code, 400)
        self.assertEqual(self.post({"statistics": 1, "database": "fake"}, **flag).status_code, 400)

    def check_organization_opt_out(self, scope):
        self.preferences(scope, organization=False)
        other = "user" if scope == "global" else "global"
        self.preferences(other, organization=True)
        self.assertEqual(self.post({"statistics": 1}, HTTP_X_SPECIFY_ORGANIZATION="1").status_code, 202)
        payload = json.loads(self.connection.request.call_args.kwargs["body"])
        self.assertNotIn("organization", payload)
        self.assertEqual(payload["counters"], [dict(key="statistics", count=1)])

    def test_global_organization_opt_out(self):
        self.check_organization_opt_out("global")

    def test_user_organization_opt_out(self):
        self.check_organization_opt_out("user")

    def test_retry_drops_only_the_unsupported_field(self):
        self.preferences("global", organization=True)
        self.preferences("user", organization=True)
        response = self.connection.getresponse.return_value.__enter__.return_value
        for reason in ("schema", "catalog"):
            type(response).status = PropertyMock(side_effect=[422, 202])
            response.read.return_value = json.dumps({"reason": reason}).encode()
            self.connection.request.reset_mock()
            self.assertEqual(self.post({"statistics": 1}, HTTP_X_SPECIFY_ORGANIZATION="1").status_code, 202)
            first, retry = [json.loads(call.kwargs["body"]) for call in self.connection.request.call_args_list]
            if reason == "schema":
                del first["organization"]
            else:
                first["release"] = "unknown"
            self.assertEqual(retry, first)

    def test_detail_retry_preserves_totals_and_sharing_choice(self):
        response = self.connection.getresponse.return_value.__enter__.return_value
        type(response).status = PropertyMock(side_effect=[422, 202, 422])
        response.read.return_value = b'{"reason":"schema"}'
        pages = {"security.open#subpage#user": 2}
        counts = {"record.view#table#locality": 3, "record.view#table#collectionobject": 1, **pages}
        self.assertEqual(self.post(counts, HTTP_X_SPECIFY_ORGANIZATION="1").status_code, 202)
        first, retry = [json.loads(call.kwargs["body"]) for call in self.connection.request.call_args_list]
        self.assertEqual(first["organization"]["database"], "Demo_Fish-2$")
        self.assertEqual(first["counters"], [
            dict(key="record.view", table="locality", count=3),
            dict(key="record.view", table="collectionobject", count=1),
            dict(key="security.open", subpage="user", count=2),
        ])
        self.assertEqual(retry, dict(first, counters=[dict(key="record.view", count=4)]))
        self.assertEqual(self.post(pages).status_code, 202)
        self.assertEqual(self.connection.request.call_count, 3)

    def check_opt_out(self, scope):
        self.preferences(scope, usage=False, organization=True)
        self.assertEqual(self.post({"statistics": 1}, HTTP_X_SPECIFY_ORGANIZATION="1").status_code, 403)
        self.https.assert_not_called()

    def test_global_opt_out(self):
        self.check_opt_out("global")

    def test_user_opt_out(self):
        self.check_opt_out("user")
