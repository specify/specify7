from django.db import connection
from django.db.migrations.executor import MigrationExecutor

from specifyweb.specify.tests.test_api import ApiTransactionTests


class QueryMigrationRollbackTests(ApiTransactionTests):
    def test_rollback_preserves_owned_queries_and_removes_sharing(self):
        executor = MigrationExecutor(connection)
        latest = executor.loader.graph.leaf_nodes()
        self.addCleanup(lambda: MigrationExecutor(connection).migrate(latest))
        apps = executor.loader.project_state(latest).apps

        User = apps.get_model('specify', 'Specifyuser')
        Query = apps.get_model('specify', 'Spquery')
        QueryField = apps.get_model('specify', 'Spqueryfield')
        Folder = apps.get_model('stored_queries', 'QueryFolder')
        Membership = apps.get_model('stored_queries', 'QueryFolderMembership')
        Favorite = apps.get_model('stored_queries', 'QueryFavorite')
        Archive = apps.get_model('stored_queries', 'QueryArchive')
        Share = apps.get_model('permissions', 'SpqueryShare')

        owner = User.objects.create(name='rollback_owner', password='unusable')
        recipient = User.objects.create(name='rollback_recipient', password='unusable')
        queries = [
            Query.objects.create(
                name=name, contextname='CollectionObject', contexttableid=1,
                specifyuser=user,
            )
            for name, user in (
                ('archived', owner),
                ('individually shared', owner),
                ('collection shared', owner),
                ('discipline shared', owner),
                ('division shared', owner),
                ('everyone shared', owner),
                ('recipient copy', recipient),
            )
        ]
        field = QueryField.objects.create(
            query=queries[0], fieldname='CatalogNumber', operstart=1,
            position=0, sorttype=0, startvalue='', stringid='1',
            tablelist='1',
        )
        Archive.objects.create(owner=owner, query=queries[0])
        Favorite.objects.create(owner=owner, query=queries[1])
        Share.objects.create(
            collection_id=self.collection.id, query=queries[1], recipient=recipient,
        )
        recipient_folder = Folder.objects.create(
            name='received', owner=recipient, section='shared',
        )
        Membership.objects.create(
            owner=recipient, query=queries[1], section='shared',
            folder=recipient_folder,
        )
        Favorite.objects.create(owner=recipient, query=queries[1])
        for group, query in zip(
            ('collection', 'discipline', 'division', 'everyone'), queries[2:6]
        ):
            folder = Folder.objects.create(
                name=group, owner=owner, section='personal',
                sharing_group=group,
                sharing_scope_id=1 if group != 'everyone' else None,
            )
            Membership.objects.create(
                owner=owner, query=query, section='personal', folder=folder,
                sharing_folder=folder,
            )
        executor.migrate([
            ('stored_queries', None),
            ('permissions', '0008_attachment_import_role'),
        ])
        table_names = connection.introspection.table_names()
        for table in (
            'spqueryuserfolder', 'spqueryuserfoldermembership',
            'spqueryfavorite', 'spqueryarchive', 'spqueryshare',
        ):
            self.assertNotIn(table, table_names)
        self.assertEqual(
            list(Query.objects.filter(id__in=[query.id for query in queries])
                 .order_by('id').values_list('id', 'specifyuser_id')),
            [(query.id, query.specifyuser_id) for query in queries],
        )
        self.assertTrue(
            QueryField.objects.filter(id=field.id, query=queries[0]).exists()
        )

        MigrationExecutor(connection).migrate(latest)
        self.assertEqual(Share.objects.count(), 0)
        self.assertEqual(Membership.objects.count(), 0)
        self.assertEqual(Archive.objects.count(), 0)
        self.assertEqual(Favorite.objects.count(), 0)
        self.assertEqual(
            Query.objects.filter(id__in=[query.id for query in queries]).count(),
            len(queries),
        )
