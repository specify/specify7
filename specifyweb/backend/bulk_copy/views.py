import json
import logging
from collections import defaultdict
from contextlib import suppress
from datetime import timedelta
from itertools import batched
from uuid import uuid4

from django import http
from django.db import transaction
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from kombu.exceptions import OperationalError  # type: ignore[import-untyped]
from redis.exceptions import RedisError

from specifyweb.backend.bulk_copy import bulk_copy
from specifyweb.backend.bulk_copy.bulk_delete_task import (
    _checked_delete_ids,
    _deletion_targets,
    _parse_delete_query,
    _query_record_ids,
    _record_set_ids,
    _valid_delete_target,
    bulk_delete_task,
    query_target_digest,
)
from specifyweb.backend.bulk_copy.permissions import check_bulk_delete_permissions
from specifyweb.backend.cache.redis.connect import RedisConnection, RedisString
from specifyweb.backend.delete_blockers.views import collect_delete_impact
from specifyweb.backend.permissions.permissions import has_table_permission
from specifyweb.backend.stored_queries.access import ensure_query_write_access
from specifyweb.middleware.general import require_GET
from specifyweb.specify.api.crud import (
    get_discipline_delete_guard_blockers,
    get_model_or_404,
    is_discipline,
    prepare_discipline_for_delete,
)
from specifyweb.specify.models import Collection, Container, Spquery, Spqueryfield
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
    targets = _deletion_targets(collection, target)
    if target is Spqueryfield:
        targets = targets.select_related('query')
    blocked_by: set[str] = set()
    related_ids: dict[str, set[int]] = defaultdict(set)
    # Follow protected relationships once per batch instead of once per row.
    for batch in batched(ids, 500):
        objects = list(targets.filter(pk__in=batch))
        if len(objects) != len(batch):
            raise http.Http404
        if target in (Spquery, Spqueryfield):
            for obj in objects:
                ensure_query_write_access(obj, user.id)
        if is_discipline(target):
            for obj in objects:
                guards = get_discipline_delete_guard_blockers(obj)
                if guards:
                    blocked_by.update(blocker['table'] for blocker in guards)
                    continue
                # Match single-record deletion without keeping any setup or tree changes.
                with transaction.atomic(using=targets.db):
                    prepare_discipline_for_delete(obj, related_ids=related_ids)
                    blocked_by.update(
                        collect_delete_impact(
                            [obj], targets.db, collection, user, related_ids, known_blockers=blocked_by
                        )
                    )
                    transaction.set_rollback(True, using=targets.db)
            continue
        blocked_by.update(
            collect_delete_impact(
                objects, targets.db, collection, user, related_ids, known_blockers=blocked_by
            )
        )

    # Never return related record IDs or identify tables the user cannot read.
    if not blocked_by:
        # A tree descendant can also be one of the selected records.
        related_ids[target.specify_model.name].difference_update(ids)
        counts = {}
        for name, record_ids in sorted(related_ids.items()):
            if not record_ids:
                continue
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
                *([record_set_id] if record_set_id is not None else []),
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
