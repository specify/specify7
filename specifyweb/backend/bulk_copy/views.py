import json
import logging
from contextlib import suppress
from datetime import timedelta
from uuid import uuid4

from django import http
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from kombu.exceptions import OperationalError  # type: ignore[import-untyped]
from redis.exceptions import RedisError

from specifyweb.backend.bulk_copy import bulk_copy
from specifyweb.backend.bulk_copy.bulk_delete_task import (
    _checked_delete_ids,
    _parse_delete_query,
    _query_record_ids,
    _record_set_ids,
    _valid_delete_target,
    bulk_delete_impact,
    bulk_delete_task,
    query_target_digest,
    related_record_digest,
)
from specifyweb.backend.bulk_copy.permissions import check_bulk_delete_permissions
from specifyweb.backend.cache.redis.connect import RedisConnection, RedisString
from specifyweb.backend.permissions.permissions import has_table_permission
from specifyweb.middleware.general import require_GET
from specifyweb.specify.api.crud import get_model_or_404
from specifyweb.specify.models import Collection, Container
from specifyweb.specify.views import api_view, login_maybe_required

logger = logging.getLogger(__name__)

collection_bulk_copy = api_view(bulk_copy.collection_dispatch_bulk_copy)
collection_bulk = api_view(bulk_copy.collection_dispatch_bulk)


def _bulk_delete_status_key(collection_id: int, user_id: int, task_id: str) -> str:
    return f'bulk_delete:{collection_id}:{user_id}:{task_id}'


def _job_service_unavailable() -> http.JsonResponse:
    logger.exception('Bulk delete job service unavailable')
    return http.JsonResponse({'error': 'Bulk delete service unavailable.'}, status=503)


def _delete_request(request) -> dict | None:
    try:
        data = json.loads(request.body)
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    if 'record_set_id' in data:
        # A set is a complete target. Never fall back to a query or client IDs.
        if data['record_set_id'] is None or 'ids' in data or 'query' in data:
            return None
    if not _valid_delete_target(data.get('ids', []), data.get('query'), data.get('record_set_id')):
        return None
    return data


@login_maybe_required
@require_POST
def bulk_delete_blockers(request, model: str) -> http.HttpResponse:
    """Check the worker's targets without scheduling or deleting anything."""
    data = _delete_request(request)
    if data is None:
        return http.JsonResponse({'error': 'Invalid request.'}, status=400)
    ids = data.get('ids', [])
    record_set_id = data.get('record_set_id')
    collection = request.specify_collection
    user = request.specify_user
    target = get_model_or_404(model)
    check_bulk_delete_permissions(
        collection, user, target,
        from_query=not ids and record_set_id is None,
        from_record_set=record_set_id is not None,
    )
    if not request.specify_user_agent:
        return http.HttpResponseForbidden()
    query_details: dict = {}
    if record_set_id is not None:
        ids = _record_set_ids(collection, user, target, record_set_id)
        query_details['target_digest'] = query_target_digest(collection, target, ids, record_set_id)
    elif not ids:
        try:
            ids, row_count = _query_record_ids(collection, user, target, data['query'])
        except (KeyError, ValueError, TypeError, AssertionError):
            return http.JsonResponse({'error': 'Invalid query.'}, status=400)
        query_details = {
            'row_count': row_count,
            'target_digest': query_target_digest(collection, target, ids),
        }

    _checked_delete_ids(collection, target, ids)
    blocked_by, related_ids = bulk_delete_impact(collection, user, target, ids)

    # Never return related record IDs or identify tables the user cannot read.
    if not blocked_by:
        if related_ids:
            query_details['related_digest'] = related_record_digest(related_ids)
        counts = {}
        for name, record_ids in sorted(related_ids.items()):
            if has_table_permission(collection.id, user.id, name, 'read'):
                counts[name] = len(record_ids)
            else:
                query_details['has_hidden_related'] = True
        if counts:
            query_details['related'] = counts
    return http.JsonResponse({
        **query_details,
        'count': len(ids),
        'blocked': bool(blocked_by),
        'tables': sorted(
            name for name in blocked_by
            if has_table_permission(collection.id, user.id, name, 'read')
        ),
    })


@login_maybe_required
@require_POST
def bulk_delete_background(request, model: str) -> http.HttpResponse:
    """Dispatch a Celery task to bulk-delete records in the background.

    Accepts selected IDs, a query, or a checked Record Set.
    """
    data = _delete_request(request)
    if data is None:
        return http.JsonResponse({'error': 'Invalid request.'}, status=400)
    ids = data.get('ids', [])
    spquery = data.get('query')
    record_set_id = data.get('record_set_id')
    from_query = not ids and record_set_id is None
    target = get_model_or_404(model)
    collection = request.specify_collection
    user = request.specify_user
    check_bulk_delete_permissions(
        collection, user, target, from_query=from_query, from_record_set=record_set_id is not None
    )
    if not request.specify_user_agent:
        return http.HttpResponseForbidden()
    checked_ids = ids
    if from_query:
        try:
            if target in (Collection, Container):
                checked_ids, _ = _query_record_ids(collection, user, target, data['query'])
            else:
                _parse_delete_query(collection, target, data['query'])
        except (KeyError, ValueError, TypeError, AssertionError):
            return http.JsonResponse({'error': 'Invalid query.'}, status=400)
    elif record_set_id is not None:
        if not data.get('target_digest'):
            return http.JsonResponse({'error': 'Missing Record Set confirmation.'}, status=400)
        checked_ids = _record_set_ids(collection, user, target, record_set_id)
        if not checked_ids or data['target_digest'] != query_target_digest(
            collection, target, checked_ids, record_set_id
        ):
            return http.JsonResponse({'error': 'Record Set members changed.'}, status=409)
    _checked_delete_ids(collection, target, checked_ids)

    # Celery has no result metadata while a task is waiting for a worker.
    # Register its owner before dispatch so even pending jobs are private.
    task_id = str(uuid4())
    key = _bulk_delete_status_key(collection.id, user.id, task_id)
    try:
        jobs = RedisString(RedisConnection())
        jobs.set(
            key,
            json.dumps({
                'model': model,
                'from_query': from_query,
                'from_record_set': record_set_id is not None,
            }),
            time_to_live=bulk_delete_task.app.conf.result_expires or timedelta(days=1),
        )
    except (ValueError, RedisError):
        return _job_service_unavailable()
    try:
        bulk_delete_task.apply_async(
            [
                collection.id,
                user.id,
                request.specify_user_agent.id,
                model,
                ids,
                spquery,
                data.get('target_digest'),
                record_set_id,
                data.get('related_digest'),
            ],
            task_id=task_id,
        )
    except (OperationalError, RedisError):
        # If Redis is also down the registration will expire on its own.
        with suppress(RedisError):
            jobs.delete(key)
        return _job_service_unavailable()
    return http.JsonResponse({'task_id': task_id})


@login_maybe_required
@require_GET
@never_cache
def bulk_delete_status(request, task_id: str) -> http.HttpResponse:
    """Only the requester in the original collection can check this job."""
    collection = request.specify_collection
    user = request.specify_user
    key = _bulk_delete_status_key(collection.id, user.id, task_id)
    try:
        job = RedisString(RedisConnection()).get(key)
    except (ValueError, RedisError):
        return _job_service_unavailable()
    if job is None:
        return http.HttpResponseNotFound()
    scope = json.loads(job)
    check_bulk_delete_permissions(
        collection, user, get_model_or_404(scope['model']),
        from_query=scope['from_query'], from_record_set=scope.get('from_record_set', False),
    )
    if not request.specify_user_agent:
        return http.HttpResponseForbidden()
    try:
        result = bulk_delete_task.AsyncResult(task_id)
        state = result.state
        info = result.info if state in ('PROGRESS', 'SUCCESS') else None
    except (OperationalError, RedisError):
        return _job_service_unavailable()
    # Keep worker exceptions and arbitrary result metadata out of the response.
    progress = None
    if isinstance(info, dict):
        current, total = info.get('current'), info.get('total')
        if type(current) is int and type(total) is int and 0 <= current <= total:
            progress = {'current': current, 'total': total}
    return http.JsonResponse({
        'taskstatus': state,
        'taskprogress': progress,
        'taskid': task_id,
    })
