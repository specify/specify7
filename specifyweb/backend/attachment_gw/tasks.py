import logging
from datetime import timedelta

from celery.signals import worker_ready  # type: ignore[import-untyped]
from django.db import DEFAULT_DB_ALIAS, transaction
from django.utils import timezone
from kombu.exceptions import OperationalError  # type: ignore[import-untyped]
from redis.exceptions import RedisError
from requests import RequestException

from specifyweb.celery_tasks import app
from specifyweb.specify.models import Attachment

from .models import PendingAttachmentDeletion

logger = logging.getLogger(__name__)

BATCH_SIZE = 50
RETRY_DELAY = timedelta(minutes=5)
SWEEP_SECONDS = 60


@app.task(ignore_result=True)
def delete_pending_files(using: str = DEFAULT_DB_ALIAS, ids: list[int] | None = None) -> None:
    """Claim a batch briefly, then contact the asset server outside the transaction."""
    pending = PendingAttachmentDeletion.objects.using(using)
    with transaction.atomic(using=using):
        now = timezone.now()
        due = pending.select_for_update().filter(next_attempt__lte=now)
        if ids is not None:
            due = due.filter(pk__in=ids)
        batch = list(due.order_by("next_attempt", "pk").values_list("pk", "location")[:BATCH_SIZE])
        if not batch:
            return
        # A failed request or interrupted worker leaves the row eligible for retry.
        pending.filter(pk__in=[pk for pk, _ in batch]).update(next_attempt=now + RETRY_DELAY)

    from .views import AttachmentError, delete_attachment_file

    attachments = Attachment.objects.using(using)
    finished = []
    for pk, location in batch:
        # A file can be reattached while an earlier request is still in flight.
        if not attachments.filter(attachmentlocation=location).exists():
            try:
                delete_attachment_file(location)
            except (AttachmentError, RequestException):
                logger.warning("Attachment cleanup %s failed and will be retried", pk, exc_info=True)
                continue
        finished.append(pk)
    pending.filter(pk__in=finished).delete()


def queue_cleanup(using: str = DEFAULT_DB_ALIAS, ids: list[int] | None = None) -> None:
    # Don't accumulate sweeps while a worker is busy with a large deletion.
    try:
        delete_pending_files.apply_async(
            args=(using, ids), expires=SWEEP_SECONDS if ids is None else None, retry=False
        )
    except (OperationalError, RedisError):
        logger.exception("Could not queue attachment cleanup. The next sweep will retry.")


@worker_ready.connect
def schedule_attachment_cleanup(sender, **kwargs) -> None:
    # Specify runs a Celery worker without a separate Beat scheduler.
    sender.timer.call_repeatedly(SWEEP_SECONDS, queue_cleanup)
