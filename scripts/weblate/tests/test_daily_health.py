"""Exercise the daily check with Weblate responses and no network access."""

import json
import os
import subprocess
import tempfile
import textwrap
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
WORKFLOW = ROOT / ".github/workflows/weblate-daily-health.yml"
FORMS = {"slug": "forms", "locked": False}
REPORT = {"slug": "report", "locked": True}
NEXT = "/api/projects/specify-7/components/?cursor=abc"

# Only serve the read-only requests made by the workflow. Fail on any other URL.
MOCK_CURL = r"""
curl() {
  local output
  while [ "$#" -gt 1 ]; do
    case "$1" in
      --output) output="$2"; shift ;;
      --request|--data) echo "Unexpected write" >&2; return 1 ;;
    esac
    shift
  done
  case "$1" in
    https://hosted.weblate.org/api/projects/specify-7/repository/)
      echo '{"needs_merge":false,"needs_push":false,"needs_commit":false}' > "$output" ;;
    https://hosted.weblate.org/api/projects/specify-7/components/)
      cp "$RUNNER_TEMP/first" "$output" || return 1 ;;
    https://hosted.weblate.org/api/projects/specify-7/components/\?cursor=abc)
      cp "$RUNNER_TEMP/second" "$output" || return 1 ;;
    *) return 1 ;;
  esac
  printf 200
}
"""


class DailyHealthTests(unittest.TestCase):
    def check_pages(self, first, second=None, *, expected_code=0):
        # Run the actual shell block from the last step, with no project secrets.
        step = WORKFLOW.read_text().split("- name: Check Weblate and notify Slack", 1)[1]
        script = textwrap.dedent(step.split("run: |\n", 1)[1])
        with tempfile.TemporaryDirectory() as temp:
            Path(temp, "first").write_text(json.dumps(first))
            Path(temp, "second").write_text(json.dumps(second))
            result = subprocess.run(
                ["bash", "-e", "-c", MOCK_CURL + script],
                env={
                    "PATH": os.environ["PATH"],
                    "RUNNER_TEMP": temp,
                    "WEBLATE_API_TOKEN": "test",
                    "GITHUB_REF_NAME": "test",
                    "GITHUB_RUN_URL": "local",
                    "SLACK_WEBLATE_WEBHOOK_URL": "",
                    "UNLOCK_ALL_COMPONENTS": "false",
                    "APP_PO_CHECK_OUTCOME": "success",
                    "PO_CHECK_OUTCOME": "success",
                    "PO_REPAIR_OUTCOME": "skipped",
                },
                capture_output=True,
                text=True,
                timeout=10,
            )
        self.assertEqual(result.returncode, expected_code, result.stdout + result.stderr)
        self.assertNotIn("Unexpected write", result.stderr)
        return result.stdout

    def test_cursor_page_without_count(self):
        output = self.check_pages({"next": None, "results": [FORMS]})
        self.assertIn("Weblate is healthy", output)

    def test_counts_locks_across_cursor_pages(self):
        output = self.check_pages(
            {"next": NEXT, "results": [FORMS]},
            {"next": None, "results": [REPORT]},
        )
        self.assertIn("1 of 2 components are locked: report", output)

    def test_still_checks_reported_total(self):
        output = self.check_pages(
            {"count": 2, "next": None, "results": [FORMS]}, expected_code=1
        )
        self.assertIn("lock status is incomplete", output)

    def test_rejects_duplicate_components_without_count(self):
        output = self.check_pages(
            {"next": NEXT, "results": [FORMS]},
            {"next": None, "results": [FORMS]},
            expected_code=1,
        )
        self.assertIn("lock status is incomplete", output)

    def test_rejects_incomplete_or_malformed_pages(self):
        for page in (
            {"results": [FORMS]},
            {"next": None, "results": []},
            {"next": None, "results": [{"slug": "forms"}]},
            {"next": None, "results": [{"slug": "forms", "locked": "false"}]},
            {"count": "1", "next": None, "results": [FORMS]},
        ):
            with self.subTest(page=page):
                output = self.check_pages(page, expected_code=1)
                self.assertIn("unexpected component lock response", output)
