from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('stored_queries', '0002_folder_sharing'),
    ]

    operations = [
        migrations.AlterField(
            model_name='queryfolder',
            name='sharing_group',
            field=models.CharField(blank=True, max_length=10, null=True),
        ),
        migrations.AddField(
            model_name='queryfolder',
            name='sharing_scope_id',
            field=models.IntegerField(blank=True, null=True),
        ),
    ]
