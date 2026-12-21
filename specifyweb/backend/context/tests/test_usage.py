import json
import os
from unittest.mock import patch
from uuid import UUID

from django.test import override_settings

from specifyweb.backend.context import usage
from specifyweb.specify.tests.test_api import ApiTests


@override_settings(VERSION="7.12.2")
class TestUsage(ApiTests):
    def setUp(self):
        super().setUp()
        self.client.force_login(self.specifyuser)
        self.client.cookies["collection"] = str(self.collection.id)
        self.enterContext(patch.dict(os.environ, STATS_URL="https://sp7-stats.specifycloud.org/capture"))
        self.https = self.enterContext(patch.object(usage, "HTTPSConnection"))
        self.connection = self.https.return_value
        self.connection.getresponse.return_value.__enter__.return_value.status = 202

    def post(self, counts):
        return self.client.post("/telemetry/v1/usage", counts, content_type="application/json",
                                HTTP_REFERER="https://private.invalid/?q=private")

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
        too_many = dict.fromkeys(sorted(usage._tools())[:33], 1)
        self.assertEqual(self.post(too_many).status_code, 400)
        self.https.assert_not_called()

    def check_opt_out(self, scope):
        response = self.client.post(f"/context/{scope}_resource/", {
            "name": f"{scope.title()}Preferences", "mimetype": "application/json", "metadata": "",
            "data": json.dumps({"general": {"telemetry": {"usage": False}}}),
        }, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.post({"statistics": 1}).status_code, 403)
        self.https.assert_not_called()

    def test_global_opt_out(self):
        self.check_opt_out("global")

    def test_user_opt_out(self):
        self.check_opt_out("user")
