
import re

from specifyweb.backend.businessrules.orm_signal_handler import orm_signal_handler
from specifyweb.specify.utils.scoping import Scoping
from specifyweb.specify import models
from specifyweb.specify.models_utils.models_by_table_id import get_model_by_table_id, models_iterator
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from django.db import transaction
from django.db.models.signals import pre_save
from django.dispatch import receiver
from django.apps import apps
from django.core.exceptions import ValidationError

from specifyweb.backend.businessrules.exceptions import AbortSave, BusinessRuleException
from specifyweb.specify.utils.attachment import validate_resource_url

JOINTABLE_NAME_RE = re.compile('(.*)attachment')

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


@receiver(pre_save, sender=models.Attachment)
def validate_attachment_on_save(sender, instance, using, update_fields, raw, **kwargs):
    if raw:
        return
    resource_url = instance.resourceurl
    location = instance.attachmentlocation
    if update_fields is not None and not {
        'resourceurl', 'attachmentlocation'
    } <= update_fields:
        persisted = (
            sender.objects.using(using).select_for_update()
            .values('resourceurl', 'attachmentlocation')
            .get(pk=instance.pk)
        )
        if 'resourceurl' not in update_fields:
            resource_url = persisted['resourceurl']
        if 'attachmentlocation' not in update_fields:
            location = persisted['attachmentlocation']

    if resource_url is not None and not isinstance(resource_url, str):
        raise BusinessRuleException(
            'Enter a valid HTTP or HTTPS media URL.',
            {'table': 'Attachment', 'localizationKey': 'invalidExternalResourceUrl'},
        )
    validate_attachment_sources(resource_url, location)
    if resource_url and resource_url.strip():
        try:
            validate_resource_url(resource_url)
        except ValidationError as error:
            raise BusinessRuleException(
                'Enter a valid HTTP or HTTPS media URL.',
                {'table': 'Attachment', 'localizationKey': 'invalidExternalResourceUrl'},
            ) from error


def validate_attachment_sources(resource_url, location):
    if (resource_url or '').strip() and (location or '').strip():
        raise BusinessRuleException(
            'An attachment cannot have both a media URL and a managed file.',
            {'table': 'Attachment', 'localizationKey': 'attachmentSourceConflict'},
        )


@orm_signal_handler('post_delete', 'Attachment')
def attachment_deletion(attachment):
    from specifyweb.backend.attachment_gw.views import delete_attachment_file
    if attachment.attachmentlocation is not None:
        delete_attachment_file(attachment.attachmentlocation)


def get_attachee(jointable_inst):
    main_table_name = JOINTABLE_NAME_RE.match(
        jointable_inst.__class__.__name__).group(1)
    return getattr(jointable_inst, main_table_name.lower())


def get_jointable_model(main_table_model):
    jointable_name = f"{main_table_model.__name__}attachment"
    return apps.get_model(main_table_model._meta.app_label, jointable_name)
