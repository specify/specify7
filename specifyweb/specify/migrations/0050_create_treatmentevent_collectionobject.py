from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ('specify', '0049_determination_current_taxon_index'),
    ]

    operations = [
        migrations.CreateModel(
            name='Treatmentevent_collectionobject',
            fields=[
                ('id', models.AutoField(db_column='TreatmentEventCollectionObjectID', primary_key=True, serialize=False)),
                ('collectionobject', models.ForeignKey(db_column='CollectionObjectID', on_delete=django.db.models.deletion.CASCADE, related_name='+', to='specify.collectionobject')),
                ('treatmentevent', models.ForeignKey(db_column='TreatmentEventID', on_delete=django.db.models.deletion.CASCADE, related_name='+', to='specify.treatmentevent')),
            ],
            options={
                'db_table': 'treatmentevent_collectionobject',
                'constraints': [
                    models.UniqueConstraint(
                        fields=('treatmentevent', 'collectionobject'),
                        name='treatmentevent_collectionobject_pair',
                    ),
                ],
            },
        ),
    ]
