from django.db import migrations, models
from django.utils import timezone


class Migration(migrations.Migration):
    dependencies = [
        ("attachment_gw", "0002_add_matchingmode"),
    ]

    operations = [
        migrations.CreateModel(
            name="PendingAttachmentDeletion",
            fields=[
                ("id", models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("location", models.CharField(max_length=128)),
                ("next_attempt", models.DateTimeField(db_index=True, default=timezone.now)),
            ],
        ),
    ]
