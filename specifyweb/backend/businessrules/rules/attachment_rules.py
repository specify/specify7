
import re
from contextlib import contextmanager
from contextvars import ContextVar
from itertools import batched

from specifyweb.backend.businessrules.orm_signal_handler import orm_signal_handler
from specifyweb.specify.utils.scoping import Scoping
from specifyweb.specify import models
from specifyweb.specify.models_utils.models_by_table_id import get_model_by_table_id, models_iterator
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from django.db import transaction
from django.apps import apps

from specifyweb.backend.businessrules.exceptions import AbortSave

JOINTABLE_NAME_RE = re.compile('(.*)attachment')

_pending_files: ContextVar[dict[str, list[int]] | None] = ContextVar("pending_files", default=None)


@contextmanager
def defer_attachment_file_deletion():
    """Keep external file deletes out of a transaction that can still roll back."""
    from specifyweb.backend.attachment_gw.tasks import BATCH_SIZE, queue_cleanup

    pending: dict[str, list[int]] = {}
    token = _pending_files.set(pending)
    try:
        yield
        # Process only committed rows. A worker sweep picks up missed callbacks.
        for using, ids in pending.items():
            for batch in batched(ids, BATCH_SIZE):
                transaction.on_commit(
                    lambda db=using, keys=batch: queue_cleanup(db, list(keys)),
                    using=using,
                    robust=True,
                )
    finally:
        _pending_files.reset(token)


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


@orm_signal_handler('post_delete', 'Attachment')
def attachment_deletion(attachment):
    location = attachment.attachmentlocation
    if location is None:
        return
    pending = _pending_files.get()
    if pending is not None:
        from specifyweb.backend.attachment_gw.models import PendingAttachmentDeletion

        using = attachment._state.db
        entry = PendingAttachmentDeletion.objects.using(using).create(location=location)
        pending.setdefault(using, []).append(entry.pk)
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
