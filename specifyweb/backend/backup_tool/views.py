import json
import os
import time
from functools import wraps

from django import http
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from specifyweb.backend.notifications.models import Message
from specifyweb.middleware.general import require_GET
from specifyweb.backend.permissions.permissions import PermissionTarget, PermissionTargetAction, check_permission_targets
from .backup_task import backup_database_task
from .storage import backup_filename, open_backup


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

    # A later job can replace this archive before the first status poll.
    archive = open_backup(meta) if state == 'SUCCESS' else None
    if archive is not None:
        archive.close()

    taskprogress = {
        'current': int(meta.get('current') or 0),
        'total': max(int(meta.get('total') or 0), 1)
    }

    response = res.traceback if state == 'FAILURE' and getattr(res, 'traceback', None) else ''

    return http.JsonResponse({
        'taskstatus': taskstatus,
        'download_available': archive is not None,
        'taskprogress': taskprogress,
        'taskid': taskid,
        'response': response,
    })


@backup_required
@require_GET
@never_cache
def backup_download(request, taskid=None):
    task = None
    notification = None
    if taskid is not None:
        from celery.result import AsyncResult
        res = AsyncResult(taskid)
        if res.state != 'SUCCESS' or not isinstance(res.info, dict):
            return http.HttpResponseNotFound('Not ready')
        task = res.info
    elif 'notification' in request.GET:
        message_id = request.GET['notification']
        if not message_id.isdecimal() or len(message_id) > 18:
            return http.HttpResponseNotFound()
        message = Message.objects.filter(pk=message_id, user=request.specify_user).first()
        if message is None:
            return http.HttpResponseNotFound()
        try:
            notification = json.loads(message.content)
        except json.JSONDecodeError:
            return http.HttpResponseNotFound()
        if (
            not isinstance(notification, dict)
            or notification.get('type') != 'backup-succeeded'
            or notification.get('file') != backup_filename()
            or not isinstance(notification.get('size'), int)
        ):
            return http.HttpResponseNotFound()
    archive = open_backup(task, notification=notification)
    if archive is None:
        return http.HttpResponseNotFound('Not ready')
    return http.FileResponse(
        archive, as_attachment=True, filename=backup_filename(), content_type='application/gzip'
    )


@backup_required
@require_GET
@never_cache
def backup_previous(request):
    archive = open_backup()
    if archive is None:
        return http.JsonResponse({'exists': False})
    with archive:
        stat = os.fstat(archive.fileno())
    return http.JsonResponse({
        'exists': True,
        'filename': backup_filename(),
        'size': stat.st_size,
        'url': reverse('backup_latest'),
        'last_modified': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(stat.st_mtime)),
    })
