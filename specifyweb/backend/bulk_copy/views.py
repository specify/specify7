import json
from itertools import batched

from django import http
from django.views.decorators.http import require_POST

from specifyweb.backend.bulk_copy import bulk_copy
from specifyweb.backend.bulk_copy.bulk_delete_task import (
    _deletion_targets,
    _query_record_ids,
    bulk_delete_task,
    query_target_digest,
)
from specifyweb.backend.bulk_copy.permissions import check_bulk_delete_permissions
from specifyweb.backend.delete_blockers.views import collect_delete_blockers
from specifyweb.backend.permissions.permissions import (
    check_table_permissions,
    has_table_permission,
)
from specifyweb.backend.stored_queries.access import ensure_query_write_access
from specifyweb.middleware.general import require_GET
from specifyweb.specify.api.crud import (
    get_discipline_delete_guard_blockers,
    get_model_or_404,
    is_discipline,
)
from specifyweb.specify.models import Spquery, Spqueryfield
from specifyweb.specify.views import api_view, login_maybe_required

collection_bulk_copy = api_view(bulk_copy.collection_dispatch_bulk_copy)
collection_bulk = api_view(bulk_copy.collection_dispatch_bulk)


@login_maybe_required
@require_POST
def bulk_delete_blockers(request, model: str) -> http.JsonResponse:
    """Check the worker's targets without scheduling or deleting anything."""
    try:
        data = json.loads(request.body)
    except ValueError:
        return http.JsonResponse({'error': 'Invalid request.'}, status=400)
    if not isinstance(data, dict):
        return http.JsonResponse({'error': 'Invalid request.'}, status=400)
    ids = data.get('ids', [])
    collection = request.specify_collection
    user = request.specify_user
    target = get_model_or_404(model)
    check_bulk_delete_permissions(collection, user, target, from_query=not ids)
    if not isinstance(ids, list) or any(type(pk) is not int or pk <= 0 for pk in ids):
        return http.JsonResponse({'error': 'Invalid record IDs.'}, status=400)
    query_details = {}
    if ids:
        check_table_permissions(collection, user, target, 'read')
        if len(set(ids)) != len(ids):
            return http.JsonResponse({'error': 'Duplicate record IDs.'}, status=400)
    else:
        query = data.get('query')
        if not isinstance(query, dict):
            return http.JsonResponse({'error': 'Missing query.'}, status=400)
        try:
            ids, row_count = _query_record_ids(collection, user, target, query)
        except (KeyError, ValueError, TypeError, AssertionError):
            return http.JsonResponse({'error': 'Invalid query.'}, status=400)
        query_details = {
            'row_count': row_count,
            'target_digest': query_target_digest(collection, target, ids),
        }

    targets = _deletion_targets(collection, target)
    if target is Spqueryfield:
        targets = targets.select_related('query')
    blocked_by: set[str] = set()
    # Follow protected relationships once per batch instead of once per row.
    for batch in batched(ids, 500):
        objects = list(targets.filter(pk__in=batch))
        if len(objects) != len(batch):
            raise http.Http404
        if target in (Spquery, Spqueryfield):
            for obj in objects:
                ensure_query_write_access(obj, user.id)
        if is_discipline(target):
            # The worker checks these guards before preparing a discipline.
            blocked_by.update(
                blocker['table'] for obj in objects
                for blocker in get_discipline_delete_guard_blockers(obj)
            )
            continue
        blocked_by.update(
            blocker['table']
            for blocker in collect_delete_blockers(objects, targets.db)
        )

    # Never return related record IDs or identify tables the user cannot read.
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
def bulk_delete_background(request, model: str) -> http.JsonResponse:
    """Dispatch a Celery task to bulk-delete records in the background.

    Accepts selected ``ids`` or a ``query`` with the ``target_digest``
    returned by the blocker check. Returns the Celery task ID.
    """
    data = json.loads(request.body)
    ids = data.get('ids', [])
    spquery = data.get('query')

    check_bulk_delete_permissions(
        request.specify_collection,
        request.specify_user,
        get_model_or_404(model),
        from_query=not ids,
    )
    async_result = bulk_delete_task.apply_async([
        request.specify_collection.id,
        request.specify_user.id,
        request.specify_user_agent.id,
        model,
        ids,
        spquery,
        data.get('target_digest'),
    ])

    return http.JsonResponse({'task_id': async_result.id})


@login_maybe_required
@require_GET
def bulk_delete_status(request, task_id: str) -> http.JsonResponse:
    """Return the Celery task state for a background bulk-delete."""
    result = bulk_delete_task.AsyncResult(task_id)
    status = {
        'taskstatus': result.state,
        'taskprogress': (
            result.info if isinstance(result.info, dict) else repr(result.info)
        ),
        'taskid': task_id,
    }
    return http.JsonResponse(status)
