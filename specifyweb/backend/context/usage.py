"""Forward tool counts and optional collection details without exposing browser headers to the collector."""
import json
import os
import re
from collections import Counter
from contextlib import closing
from functools import cache
from http.client import HTTPSConnection
from pathlib import Path
from time import time
from urllib.parse import urlsplit
from uuid import uuid4

from django.conf import settings
from django.http import HttpResponse
from django.views.decorators.http import require_POST
from redis import Redis

from specifyweb.specify.models import Spappresourcedata
from .global_resources import global_directory


@cache
def _tools():
    root = Path(__file__).resolve().parents[2] / "frontend/js_src/lib/components/Telemetry"
    tools = {key: {"key": key} for key in json.loads((root / "routes.json").read_bytes()).values()}
    details = json.loads((root / "details.json").read_bytes())
    for key, group in details["routes"].items():
        for table in details["tables"][group]:
            tools[f"{key}#table#{table}"] = dict(key=key, table=table)
    for key, pages in details["subpages"].items():
        for page in pages.values():
            tools[f"{key}#subpage#{page}"] = dict(key=key, subpage=page)
    return tools


def _collector():
    url = os.getenv("STATS_URL", settings.STATS_URL)
    if not url or not re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?(?:/[a-zA-Z0-9_$-]+)*/?", url):
        return None
    target = urlsplit(url.rstrip("/"))
    # An existing installation-statistics URL needs no configuration change.
    if (target.hostname in {"sp7-stats.specifycloud.org", "stats.specifycloud.org", "stats-2.specifycloud.org"}
            and target.port in (None, 443) and target.path in ("", "/capture")):
        return urlsplit("https://statistics.specifycloud.org")
    return target


def _preferences(name, **scope):
    # Specify omits defaults. Both usage and organization sharing default to on.
    try:
        row = Spappresourcedata.objects.get(
            spappresource__name=name, spappresource__mimetype="application/json", **scope
        )
    except Spappresourcedata.DoesNotExist:
        return {}
    return json.loads(row.data).get("general", {}).get("telemetry", {})


def _organization(collection):
    # Use the authorized collection and server settings, never browser-supplied names.
    discipline = collection.discipline
    division = discipline.division
    fields = dict(institution=division.institution.name, division=division.name,
                  discipline=discipline.name, discipline_type=discipline.type,
                  collection=collection.collectionname)
    database = settings.DATABASE_NAME
    if isinstance(database, str) and re.fullmatch(r"[A-Za-z0-9_$-]{1,64}", database):
        fields["database"] = database
    return {key: name for key, name in fields.items() if isinstance(name, str) and name.strip()
            and re.fullmatch(r"[^\x00-\x1f\x7f-\x9f\u2028\u2029\ud800-\udfff]{1,256}", name)}


def _send(target, payload):
    with closing(HTTPSConnection(target.netloc, timeout=2)) as connection:
        connection.request("POST", f"{target.path}/v1/usage",
                           body=json.dumps(payload, ensure_ascii=False).encode(),
                           headers={"Content-Type": "application/json"})
        with connection.getresponse() as response:
            status = response.status
            if status == 422:
                try:
                    return status, json.loads(response.read(256)).get("reason")
                except (ValueError, TypeError, AttributeError):
                    pass
            return status, None


@require_POST
def relay_usage(request):
    """Only accept a small map of approved tool names to positive integer counts."""
    try:
        if (not request.user.is_authenticated or request.specify_collection is None
                or request.headers.get("Authorization")
                or request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"):
            return HttpResponse(status=403)
        target = _collector()
        if not target:
            return HttpResponse(status=403)
        if request.content_type != "application/json" or request.GET:
            return HttpResponse(status=400)
        raw = request.read(2049)
        if len(raw) > 2048:
            return HttpResponse(status=413)
        counts = json.loads(raw)
        if not isinstance(counts, dict) or not 1 <= len(counts) <= 32 or any(
            key not in _tools() or type(n) is not int or not 1 <= n <= 1000 for key, n in counts.items()
        ):
            return HttpResponse(status=400)

        admin = _preferences("GlobalPreferences", spappresource__spappresourcedir__in=global_directory())
        user = _preferences(
            "UserPreferences", spappresource__spappresourcedir__specifyuser=request.user,
            spappresource__spappresourcedir__ispersonal=True,
            spappresource__spappresourcedir__collection=request.specify_collection,
        )
        if admin.get("usage", True) is not True or user.get("usage", True) is not True:
            return HttpResponse(status=403)

        # Bound requests per installation without tracking individual users.
        key = f"specify:{settings.DATABASE_NAME}:usage:{int(time()) // 60}"
        with Redis(host=settings.REDIS_HOST, port=settings.REDIS_PORT, db=getattr(settings, "REDIS_DB_INDEX", 0),
                   socket_connect_timeout=0.5, socket_timeout=0.5) as redis:
            with redis.pipeline() as pipe:
                sent, _ = pipe.incr(key).expire(key, 60).execute()
        if sent > 600:
            return HttpResponse(status=429)

        version = re.fullmatch(r"v?([0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})(?:\(debug\))?", settings.VERSION)
        payload = dict(schema=1, delivery_id=str(uuid4()), release=version[1] if version else "unknown",
                       counters=[dict(_tools()[k], count=n) for k, n in counts.items()])
        if (request.headers.get("X-Specify-Organization") == "1"
                and admin.get("organization", True) is True and user.get("organization", True) is True):
            if names := _organization(request.specify_collection):
                payload["organization"] = names
        status, reason = _send(target, payload)
        # Older collectors reject details before recording the batch. Restore the
        # original per-tool counts without turning a tab switch into a tool open.
        if status == 422 and reason != "catalog" and any("#" in k for k in counts):
            totals = Counter()
            for counter in payload["counters"]:
                if "subpage" not in counter:
                    totals[counter["key"]] += counter["count"]
            if not totals:
                return HttpResponse(status=202)
            payload["counters"] = [dict(key=k, count=min(n, 1000)) for k, n in totals.items()]
            status, reason = _send(target, payload)
        if status == 422 and "organization" in payload and reason != "catalog":
            del payload["organization"]
            status, _ = _send(target, payload)
        # A new release may not be registered yet. Keep the supported fields.
        if status == 422 and version:
            payload["release"] = "unknown"
            status, _ = _send(target, payload)
        return HttpResponse(status=202 if status == 202 else 503)
    except (json.JSONDecodeError, UnicodeError, RecursionError):
        return HttpResponse(status=400)
    except Exception:
        # Never return exception details or collect if preferences cannot be read.
        return HttpResponse(status=503)
