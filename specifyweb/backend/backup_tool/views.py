import time
from functools import wraps
from pathlib import Path

from django import http
from django.conf import settings
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from specifyweb.middleware.general import require_GET
from specifyweb.backend.permissions.permissions import PermissionTarget, PermissionTargetAction, check_permission_targets
from .backup_task import backup_database_task
from .storage import backup_path


class BackupPT(PermissionTarget):
    resource = "/export/backup"
    execute = PermissionTargetAction()


def backup_required(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        # Anonymous browsing must never grant access to database backups.
        if not request.user.is_authenticated:
            return http.HttpResponseForbidden()
        check_permission_targets(None, request.specify_user.id, [BackupPT.execute])
        return view(request, *args, **kwargs)

    return wrapped


@backup_required
@require_POST
def backup_start(request):
    user_id = request.specify_user.id
    try:
        task = backup_database_task.apply_async(kwargs={'user_id': user_id})
    except Exception as e:
        return http.JsonResponse({'error': 'queue-submit-failed', 'reason': str(e)}, status=500)
    return http.JsonResponse({'taskid': task.id})


@backup_required
@require_GET
def backup_status(request, taskid):
    from celery.result import AsyncResult
    res = AsyncResult(taskid)
    state = res.state
    meta = res.info if isinstance(res.info, dict) else {}

    status_map = {
        'PENDING': 'RUNNING',
        'RECEIVED': 'RUNNING',
        'STARTED': 'RUNNING',
        'PROGRESS': 'RUNNING',
        'SUCCESS': 'SUCCEEDED',
        'FAILURE': 'FAILED',
        'RETRY': 'FAILED',
    }

    taskstatus = status_map.get(state, 'FAILED')

    taskprogress = {
        'current': int(meta.get('current') or 0),
        'total': max(int(meta.get('total') or 0), 1)
    }

    response = res.traceback if state == 'FAILURE' and getattr(res, 'traceback', None) else ''

    return http.JsonResponse({
        'taskstatus': taskstatus,
        'taskprogress': taskprogress,
        'taskid': taskid,
        'response': response,
    })


@backup_required
@require_GET
@never_cache
def backup_download(request, taskid=None):
    path = backup_path()
    if taskid is not None:
        from celery.result import AsyncResult
        res = AsyncResult(taskid)
        # Old tasks recorded the pre-migration location. Only open the private archive.
        legacy_path = Path(settings.DEPOSITORY_DIR) / path.name
        if (
            res.state != 'SUCCESS'
            or not isinstance(res.info, dict)
            or res.info.get('path') not in (str(path), str(legacy_path))
        ):
            return http.HttpResponseNotFound('Not ready')
    try:
        archive = path.open('rb')
    except FileNotFoundError:
        return http.HttpResponseNotFound('File missing')
    return http.FileResponse(archive, as_attachment=True, filename=path.name, content_type='application/gzip')


@backup_required
@require_GET
@never_cache
def backup_previous(request):
    path = backup_path()
    try:
        stat = path.stat()
    except FileNotFoundError:
        return http.JsonResponse({'exists': False})
    return http.JsonResponse({
        'exists': True,
        'filename': path.name,
        'size': stat.st_size,
        'url': reverse('backup_latest'),
        'last_modified': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(stat.st_mtime)),
    })
