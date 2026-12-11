from django.db import migrations, models
from django.db.models import Count, Min


def deduplicate_grants(apps, schema_editor):
    grants = apps.get_model('permissions', 'SpqueryShare').objects.using(
        schema_editor.connection.alias
    )
    duplicates = list(grants.values('query_id', 'recipient_id').annotate(
        first_id=Min('pk'), count=Count('pk'),
    ).filter(count__gt=1))
    for duplicate in duplicates:
        grants.filter(
            query_id=duplicate['query_id'], recipient_id=duplicate['recipient_id'],
        ).exclude(pk=duplicate['first_id']).delete()


class Migration(migrations.Migration):
    dependencies = [('permissions', '0009_spqueryshare')]

    operations = [
        migrations.RunPython(deduplicate_grants),
        migrations.RemoveConstraint('spqueryshare', 'SpQueryShareUniqueIDX'),
        migrations.RemoveField('spqueryshare', 'collection'),
        migrations.AddConstraint('spqueryshare', models.UniqueConstraint(
            fields=('query', 'recipient'), name='SpQueryShareUniqueIDX',
        )),
    ]
