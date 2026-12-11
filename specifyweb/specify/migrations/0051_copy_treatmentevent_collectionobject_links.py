from contextlib import nullcontext

from django.db import migrations

from specifyweb.backend.setup_tool.schema_defaults import read_schema_config_defaults
from specifyweb.specify.migration_utils.router import use_migration_connection
from specifyweb.specify.migration_utils.schema_writer import SchemaWriter


def copy_links(apps, schema_editor):
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("""
            INSERT INTO treatmentevent_collectionobject (TreatmentEventID, CollectionObjectID)
            SELECT event.TreatmentEventID, event.CollectionObjectID
            FROM treatmentevent AS event
            LEFT JOIN treatmentevent_collectionobject AS link
              ON link.TreatmentEventID = event.TreatmentEventID
             AND link.CollectionObjectID = event.CollectionObjectID
            WHERE event.CollectionObjectID IS NOT NULL AND link.TreatmentEventID IS NULL
        """)


def clear_staged_links(apps, schema_editor):
    Link = apps.get_model('specify', 'Treatmentevent_collectionobject')
    Link.objects.using(schema_editor.connection.alias).all().delete()


def update_schema_config(apps, schema_editor, *, reverse=False):
    alias = schema_editor.connection.alias
    Discipline = apps.get_model('specify', 'Discipline')
    Item = apps.get_model('specify', 'Splocalecontaineritem')
    String = apps.get_model('specify', 'Splocaleitemstr')

    # Keep existing localized strings and settings attached to their original item.
    items = Item.objects.using(alias).filter(container__schematype=0)
    treatment_items = items.filter(container__name='treatmentevent')
    object_items = items.filter(container__name='collectionobject', name__iexact='treatmentEvents')
    old_name, new_name = ('collectionObjects', 'collectionObject') if reverse else ('collectionObject', 'collectionObjects')
    object_items.update(type=None if reverse else 'ManyToMany')

    for discipline_id, discipline_type in Discipline.objects.using(alias).values_list('pk', 'type'):
        defaults = read_schema_config_defaults(discipline_type)
        field_defaults = defaults.get('treatmentevent', {}).get('items', {}).get('collectionobjects', {})
        discipline_items = treatment_items.filter(container__discipline_id=discipline_id)
        renamed = discipline_items.filter(name__iexact=old_name)
        if renamed.exists() and not discipline_items.filter(name__iexact=new_name).exists():
            previous_label = 'Collection Object'
            for column, property_name in (('itemname', 'name'), ('itemdesc', 'desc')):
                default_text = field_defaults.get(property_name)
                if default_text is None:
                    continue
                source_text, target_text = (default_text, previous_label) if reverse else (previous_label, default_text)
                String.objects.using(alias).filter(
                    **{f'{column}__in': renamed}, language='en', text__exact=source_text,
                ).update(text=target_text)
            renamed.update(name=new_name, type=None if reverse else 'ManyToMany')

        if not reverse:
            route = use_migration_connection() if alias == 'migrations' else nullcontext()
            with route:
                writer = SchemaWriter(apps=apps, schema_defaults=defaults)
                for table_name, field_name in (
                    ('treatmentevent', 'collectionObjects'),
                    ('collectionobject', 'treatmentEvents'),
                ):
                    table = writer.add_table(name=table_name, discipline_id=discipline_id)
                    if table is not None:
                        table.add_field(name=field_name)
                writer.execute()


def restore_schema_config(apps, schema_editor):
    update_schema_config(apps, schema_editor, reverse=True)


class Migration(migrations.Migration):
    dependencies = [
        ('specify', '0050_create_treatmentevent_collectionobject'),
    ]

    operations = [
        migrations.RunPython(copy_links, clear_staged_links, atomic=True),
        migrations.RunPython(update_schema_config, restore_schema_config, atomic=True),
    ]
