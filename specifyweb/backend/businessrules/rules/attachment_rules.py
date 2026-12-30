
import logging
import re
from contextlib import contextmanager
from contextvars import ContextVar

from celery import shared_task
from django.apps import apps
from django.conf import settings
from django.db import OperationalError, transaction
from requests import RequestException

from specifyweb.backend.businessrules.exceptions import AbortSave
from specifyweb.backend.businessrules.orm_signal_handler import orm_signal_handler
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from specifyweb.specify import models
from specifyweb.specify.models_utils.models_by_table_id import get_model_by_table_id, models_iterator
from specifyweb.specify.utils.scoping import Scoping

logger = logging.getLogger(__name__)
JOINTABLE_NAME_RE = re.compile('(.*)attachment')

_defer_file_deletion = ContextVar('defer_file_deletion', default=False)


@contextmanager
def defer_attachment_file_deletion():
    """Keep external file deletes out of a transaction that can still roll back."""
    token = _defer_file_deletion.set(True)
    try:
        yield
    finally:
        _defer_file_deletion.reset(token)


attachment_tables = {model for model in models_iterator()
                     if model.__name__.endswith('attachment')}

tables_with_attachments = {apps.get_model(model._meta.app_label, model.__name__.replace('attachment', ''))
                           for model in attachment_tables}


@orm_signal_handler('pre_save')
def attachment_jointable_save(sender, obj):
    if sender not in attachment_tables:
        return

    if obj.attachment_id is None:
        raise AbortSave()

    attachee = get_attachee(obj)
    obj.attachment.tableid = attachee.specify_model.tableId
    scopetype, scope = Scoping.from_instance(attachee)
    obj.attachment.scopetype, obj.attachment.scopeid = scopetype.value, scope.id
    obj.attachment.save()


@orm_signal_handler('post_delete')
def attachment_jointable_deletion(sender, obj):
    if sender in attachment_tables:
        # Uploaded data sets have attachments that are also referenced by the uploaded records.
        # Do not delete the attachment if it being referenced by a dataset.
        # And do not delete the attachment if it is being referenced by an attachment table.
        if sender == Spdatasetattachment:
            if obj.attachment.tableid != Spdataset.specify_model.tableId:
                parent_model = get_model_by_table_id(obj.attachment.tableid)
                jointable_model = get_jointable_model(parent_model)
                if jointable_model.objects.filter(attachment_id=obj.attachment_id).count() > 0:
                    return
        else:
            if Spdatasetattachment.objects.filter(attachment_id=obj.attachment_id).count() > 0:
                obj.attachment.tableid = Spdataset.specify_model.tableId
                obj.attachment.save()
                return
        obj.attachment.delete()


@orm_signal_handler('pre_save', 'Attachment')
def attachment_save(attachment):
    if attachment.id is None and attachment.tableid is None:
        # since tableid cannot be null, use Attachment table id as placeholder.
        # the actual table id will be set when the join row is saved. (see above)
        attachment.tableid = models.Attachment.specify_model.tableId


@shared_task(bind=True, ignore_result=True, acks_late=True, max_retries=None)
def delete_unused_attachment_file(self, location, using):
    """Check for new references before each attempt to delete the file."""
    from specifyweb.backend.attachment_gw import views as gateway

    try:
        if models.Attachment.objects.using(using).filter(attachmentlocation=location).exists():
            return
        if settings.WEB_ATTACHMENT_URL in (None, ''):
            logger.warning(
                "Skipped cleanup for %r on %r because the asset server is not configured.", location, using
            )
            return
        if gateway.server_urls is None and not gateway.retry_initialization():
            raise gateway.AttachmentError("Asset server unavailable")
        gateway.delete_attachment_file(location, timeout=settings.WEB_ATTACHMENT_TIMEOUT)
    except (gateway.AttachmentError, RequestException, OperationalError) as exc:
        # Keep the location in the log even if the broker cannot accept the retry.
        logger.warning("Bulk attachment cleanup failed for %r on %r (%s).", location, using, type(exc).__name__)
        raise self.retry(exc=exc)


@orm_signal_handler('post_delete', 'Attachment')
def attachment_deletion(attachment):
    location = attachment.attachmentlocation
    if location is None:
        return
    if _defer_file_deletion.get():
        using = attachment._state.db

        def queue_cleanup():
            try:
                delete_unused_attachment_file.delay(location, using)
            except Exception:
                logger.exception("Could not queue bulk attachment cleanup for %r on %r.", location, using)

        transaction.on_commit(queue_cleanup, using=using, robust=True)
    else:
        from specifyweb.backend.attachment_gw.views import delete_attachment_file
        delete_attachment_file(location)


def get_attachee(jointable_inst):
    main_table_name = JOINTABLE_NAME_RE.match(
        jointable_inst.__class__.__name__).group(1)
    return getattr(jointable_inst, main_table_name.lower())


def get_jointable_model(main_table_model):
    jointable_name = f"{main_table_model.__name__}attachment"
    return apps.get_model(main_table_model._meta.app_label, jointable_name)
