from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('specify', '0050_restore_missing_initial_constraints'),
    ]

    operations = [
        migrations.AddField(
            model_name='attachment',
            name='resourceurl',
            field=models.CharField(
                blank=True,
                db_column='ResourceURL',
                max_length=1024,
                null=True,
            ),
        ),
    ]
