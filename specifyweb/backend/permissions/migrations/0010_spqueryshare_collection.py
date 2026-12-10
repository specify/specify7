import django.db.models.deletion
from django.db import migrations, models
from django.db.models.functions import Coalesce


class Migration(migrations.Migration):
    dependencies = [('permissions', '0009_spqueryshare')]

    operations = [
        migrations.AddField(
            model_name='spqueryshare',
            name='collection',
            field=models.ForeignKey(
                null=True, on_delete=django.db.models.deletion.CASCADE, to='specify.collection'
            ),
        ),
        migrations.AddField(
            model_name='spqueryshare',
            name='collection_key',
            field=models.GeneratedField(
                expression=Coalesce('collection', 0),
                output_field=models.IntegerField(),
                db_persist=True,
            ),
        ),
        migrations.AddConstraint(
            model_name='spqueryshare',
            constraint=models.UniqueConstraint(
                fields=('query', 'recipient', 'collection_key'),
                name='unique_spqueryshare_recipient_scope',
            ),
        ),
        migrations.RemoveConstraint(
            model_name='spqueryshare', name='unique_spqueryshare_query_recipient'
        ),
    ]
