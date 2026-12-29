from django.db import models
from django.utils import timezone
from functools import partialmethod
from specifyweb.specify.models import datamodel, custom_save
from specifyweb.backend.workbench.models import Dataset


class PendingAttachmentDeletion(models.Model):
    """A file still awaiting cleanup after its attachment was deleted."""

    location = models.CharField(max_length=128)
    next_attempt = models.DateTimeField(default=timezone.now, db_index=True)


class Spattachmentdataset(Dataset):
    specify_model = datamodel.get_table('spattachmentdataset')

    id = models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')

    matchingmode = models.CharField(
        max_length=32, null=True, default=None
    )

    object_response_fields = [
        *Dataset.object_response_fields,
        'matchingmode',
    ]

    class Meta:
        db_table = 'attachmentdataset'

    save = partialmethod(custom_save)

# from django.apps import apps

# class Spattachmentdataset(models.Model):

#     class Meta:
#         db_table = 'attachmentdataset'

#     def __init__(self, *args, **kwargs):
#         Dataset = apps.get_model('workbench', 'Dataset')
#         super(Spattachmentdataset, self).__init__(*args, **kwargs)

# Create your models here.
