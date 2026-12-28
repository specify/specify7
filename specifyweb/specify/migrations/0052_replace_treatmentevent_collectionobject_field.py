from django.db import migrations, models
from django.db.models import Count
from django.db.migrations.exceptions import IrreversibleError


def restore_links(apps, schema_editor):
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("""
            UPDATE treatmentevent AS event
            LEFT JOIN treatmentevent_collectionobject AS link
              ON link.TreatmentEventID = event.TreatmentEventID
            SET event.CollectionObjectID = link.CollectionObjectID
        """)


def check_single_link_per_event(apps, schema_editor):
    Link = apps.get_model('specify', 'Treatmentevent_collectionobject')
    if (
        Link.objects.using(schema_editor.connection.alias)
        .values('treatmentevent_id')
        .annotate(link_count=Count('pk'))
        .filter(link_count__gt=1)
        .exists()
    ):
        raise IrreversibleError(
            'The old Treatment Event schema cannot represent events linked to multiple '
            'collection objects. Resolve those links before rolling back.'
        )


class Migration(migrations.Migration):
    dependencies = [
        ('specify', '0051_copy_treatmentevent_collectionobject_links'),
    ]

    operations = [
        migrations.RunPython(migrations.RunPython.noop, restore_links, atomic=True),
        migrations.RemoveField(model_name='treatmentevent', name='collectionobject'),
        migrations.AddField(
            model_name='treatmentevent',
            name='collectionobjects',
            field=models.ManyToManyField(
                blank=True,
                related_name='treatmentevents',
                through='specify.Treatmentevent_collectionobject',
                through_fields=('treatmentevent', 'collectionobject'),
                to='specify.collectionobject',
            ),
        ),
        migrations.RunPython(migrations.RunPython.noop, check_single_link_per_event),
    ]
