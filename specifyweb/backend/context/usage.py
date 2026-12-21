"""Forward anonymous tool counts without exposing browser headers to the collector."""
import json
import os
import re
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
    routes = Path(__file__).resolve().parents[2] / "frontend/js_src/lib/components/Telemetry/routes.json"
    return frozenset(json.loads(routes.read_bytes()).values())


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


def _enabled(name, **scope):
    # Specify omits default values. Only a missing preference defaults to on.
    try:
        row = Spappresourcedata.objects.get(
            spappresource__name=name, spappresource__mimetype="application/json", **scope
        )
    except Spappresourcedata.DoesNotExist:
        return True
    return json.loads(row.data).get("general", {}).get("telemetry", {}).get("usage", True) is True


def _send(target, payload):
    with closing(HTTPSConnection(target.netloc, timeout=2)) as connection:
        connection.request("POST", f"{target.path}/v1/usage", body=json.dumps(payload),
                           headers={"Content-Type": "application/json"})
        with connection.getresponse() as response:
            return response.status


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
        raw = request.read(1025)
        if len(raw) > 1024:
            return HttpResponse(status=413)
        counts = json.loads(raw)
        if not isinstance(counts, dict) or not 1 <= len(counts) <= 32 or any(
            key not in _tools() or type(n) is not int or not 1 <= n <= 1000 for key, n in counts.items()
        ):
            return HttpResponse(status=400)

        if not _enabled("GlobalPreferences", spappresource__spappresourcedir__in=global_directory()) or not _enabled(
            "UserPreferences", spappresource__spappresourcedir__specifyuser=request.user,
            spappresource__spappresourcedir__ispersonal=True,
            spappresource__spappresourcedir__collection=request.specify_collection,
        ):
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
                       counters=[dict(key=k, count=n) for k, n in counts.items()])
        status = _send(target, payload)
        # A new Specify release may not be registered with the collector yet.
        if status == 422 and version:
            status = _send(target, dict(payload, release="unknown"))
        return HttpResponse(status=202 if status == 202 else 503)
    except (json.JSONDecodeError, UnicodeError, RecursionError):
        return HttpResponse(status=400)
    except Exception:
        # Never return exception details or collect if preferences cannot be read.
        return HttpResponse(status=503)
