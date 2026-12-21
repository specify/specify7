import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.utils import timezone


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('specify', '0048_taxontreedefitem_parent_context_delete'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='QueryFolder',
            fields=[
                ('id', models.AutoField(db_column='SpQueryUserFolderID', primary_key=True, serialize=False)),
                ('name', models.CharField(db_column='Name', max_length=256)),
                ('icon', models.CharField(db_column='Icon', blank=True, max_length=256, null=True)),
                ('icon_color', models.CharField(db_column='IconColor', blank=True, max_length=7, null=True)),
                ('section', models.CharField(db_column='Section', choices=[('personal', 'Your queries'), ('sharing', 'Queries I share'), ('shared', 'Shared queries')], default='personal', max_length=8)),
                ('sharing_group', models.CharField(db_column='SharingGroup', blank=True, max_length=10, null=True)),
                ('sharing_scope_id', models.IntegerField(db_column='SharingScopeID', blank=True, null=True)),
                ('owner', models.ForeignKey(db_column='SpecifyUserID', on_delete=django.db.models.deletion.CASCADE, related_name='query_folders', to=settings.AUTH_USER_MODEL)),
                ('parent', models.ForeignKey(db_column='ParentID', blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='children', to='stored_queries.queryfolder')),
                ('timestampcreated', models.DateTimeField(db_column='TimestampCreated', default=timezone.now, editable=False)),
                ('timestampmodified', models.DateTimeField(auto_now=True, db_column='TimestampModified', null=True)),
            ],
            options={
                'db_table': 'spqueryuserfolder',
            },
        ),
        migrations.CreateModel(
            name='QueryFolderMembership',
            fields=[
                ('id', models.AutoField(db_column='SpQueryUserFolderMembershipID', primary_key=True, serialize=False)),
                ('section', models.CharField(db_column='Section', choices=[('personal', 'Your queries'), ('sharing', 'Queries I share'), ('shared', 'Shared queries')], max_length=8)),
                ('folder', models.ForeignKey(db_column='SpQueryUserFolderID', on_delete=django.db.models.deletion.CASCADE, related_name='memberships', to='stored_queries.queryfolder')),
                ('owner', models.ForeignKey(db_column='SpecifyUserID', on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
                ('query', models.ForeignKey(db_column='SpQueryID', on_delete=django.db.models.deletion.CASCADE, related_name='folder_memberships', to='specify.spquery')),
                ('sharing_folder', models.ForeignKey(db_column='SharingFolderID', blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='shared_memberships', to='stored_queries.queryfolder')),
                ('timestampcreated', models.DateTimeField(db_column='TimestampCreated', default=timezone.now, editable=False)),
                ('timestampmodified', models.DateTimeField(auto_now=True, db_column='TimestampModified', null=True)),
            ],
            options={
                'db_table': 'spqueryuserfoldermembership',
                'constraints': [models.UniqueConstraint(fields=('owner', 'query', 'section'), name='SpQueryUserFolderMembershipUniqueIDX')],
            },
        ),
        migrations.CreateModel(
            name='QueryFavorite',
            fields=[
                ('id', models.AutoField(db_column='SpQueryFavoriteID', primary_key=True, serialize=False)),
                ('owner', models.ForeignKey(db_column='SpecifyUserID', on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
                ('query', models.ForeignKey(db_column='SpQueryID', on_delete=django.db.models.deletion.CASCADE, related_name='favorites', to='specify.spquery')),
                ('timestampcreated', models.DateTimeField(db_column='TimestampCreated', default=timezone.now, editable=False)),
                ('timestampmodified', models.DateTimeField(auto_now=True, db_column='TimestampModified', null=True)),
            ],
            options={
                'db_table': 'spqueryfavorite',
                'constraints': [models.UniqueConstraint(fields=('owner', 'query'), name='SpQueryFavoriteUniqueIDX')],
            },
        ),
        migrations.CreateModel(
            name='QueryArchive',
            fields=[
                ('id', models.AutoField(db_column='SpQueryArchiveID', primary_key=True, serialize=False)),
                ('owner', models.ForeignKey(db_column='SpecifyUserID', on_delete=django.db.models.deletion.CASCADE, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('query', models.ForeignKey(db_column='SpQueryID', on_delete=django.db.models.deletion.CASCADE, related_name='+', to='specify.spquery')),
                ('timestampcreated', models.DateTimeField(db_column='TimestampCreated', default=timezone.now, editable=False)),
                ('timestampmodified', models.DateTimeField(auto_now=True, db_column='TimestampModified', null=True)),
            ],
            options={
                'db_table': 'spqueryarchive',
                'constraints': [models.UniqueConstraint(fields=('owner', 'query'), name='SpQueryArchiveUniqueIDX')],
            },
        ),
    ]
