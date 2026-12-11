import json
from unittest.mock import patch

from django.test import Client

from specifyweb.backend.permissions.models import SpqueryShare, UserPolicy
from specifyweb.backend.stored_queries import models as stored_query_models
from specifyweb.specify import models
from specifyweb.specify.tests.test_api import ApiTests
from specifyweb.specify.tests.test_query_sharing_api import SharedQueryFixture


def sharing_state(folder, group="everyone", scope_id=None):
    return {"id": folder.id, "group": group, "scopeId": scope_id}


class QueryFolderApiTests(ApiTests):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.specifyuser)
        self.client.cookies["collection"] = str(self.collection.id)
        self.url = "/stored_query/folders/"

    def test_create_top_level_and_nested_folders_and_list_only_owned_folders(self):
        response = self.client.post(
            self.url,
            data=json.dumps({"name": "  Parent folder  ", "parentId": None}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        parent = stored_query_models.QueryFolder.objects.get(
            pk=response.json()["id"]
        )
        self.assertEqual(parent.name, "Parent folder")
        self.assertEqual(parent.owner_id, self.specifyuser.id)
        self.assertIsNone(parent.parent_id)
        self.assertEqual(parent.section, "personal")

        response = self.client.post(
            self.url,
            data=json.dumps({"name": "Child folder", "parentId": parent.id}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        child = stored_query_models.QueryFolder.objects.get(
            pk=response.json()["id"]
        )
        self.assertEqual(child.parent_id, parent.id)
        self.assertEqual(child.owner_id, self.specifyuser.id)

        other_user = models.Specifyuser.objects.create(
            name="other_folder_owner",
            password="unusable",
            isloggedin=False,
            isloggedinreport=False,
        )
        other_folder = stored_query_models.QueryFolder.objects.create(
            name="Private folder", owner=other_user
        )
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200, response.content)
        folders_by_id = {
            folder["id"]: folder for folder in response.json()["folders"]
        }
        self.assertEqual(
            folders_by_id,
            {
                parent.id: {
                    "id": parent.id,
                    "name": parent.name,
                    "parentId": None,
                    "section": "personal",
                },
                child.id: {
                    "id": child.id,
                    "name": child.name,
                    "parentId": parent.id,
                    "section": "personal",
                },
            },
        )
        self.assertNotIn(
            other_folder.id,
            {folder["id"] for folder in response.json()["folders"]},
        )

    def test_rejects_empty_names_and_folders_owned_by_another_user_as_parent(self):
        other_user = models.Specifyuser.objects.create(
            name="another_folder_owner",
            password="unusable",
            isloggedin=False,
            isloggedinreport=False,
        )
        other_folder = stored_query_models.QueryFolder.objects.create(
            name="Private parent", owner=other_user
        )

        for name in ("", "   "):
            with self.subTest(name=name):
                response = self.client.post(
                    self.url,
                    data=json.dumps({"name": name, "parentId": None}),
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 400, response.content)

        response = self.client.post(
            self.url,
            data=json.dumps({"name": "Child", "parentId": other_folder.id}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(stored_query_models.QueryFolder.objects.count(), 1)

    def test_sections_persist_and_reject_cross_section_parents(self):
        for section in ("personal", "sharing", "shared"):
            with self.subTest(section=section):
                response = self.client.post(
                    self.url,
                    data=json.dumps({"name": "Parent", "section": section}),
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 201, response.content)
                parent_id = response.json()["id"]
                self.assertEqual(response.json()["section"], section)

                response = self.client.post(
                    self.url,
                    data=json.dumps({
                        "name": "Child", "section": section, "parentId": parent_id,
                    }),
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 201, response.content)
                self.assertEqual(response.json()["parentId"], parent_id)
                self.assertEqual(response.json()["section"], section)

                for other_section in {"personal", "sharing", "shared"} - {section}:
                    response = self.client.post(
                        self.url,
                        data=json.dumps({
                            "name": "Invalid child", "section": other_section,
                            "parentId": parent_id,
                        }),
                        content_type="application/json",
                    )
                    self.assertEqual(response.status_code, 400, response.content)

        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertCountEqual(
            [folder["section"] for folder in response.json()["folders"]],
            ["personal", "personal", "sharing", "sharing", "shared", "shared"],
        )
        self.assertEqual(
            stored_query_models.QueryFolder.objects.filter(name="Child").count(), 3
        )

    def test_rejects_invalid_sections(self):
        for section in ("", "invalid", None, 1, [], {}):
            with self.subTest(section=section):
                response = self.client.post(
                    self.url,
                    data=json.dumps({"name": "Folder", "section": section}),
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(stored_query_models.QueryFolder.objects.exists())

    def test_create_and_edit_folder_appearance_and_parent(self):
        parent = stored_query_models.QueryFolder.objects.create(
            name="Parent", owner=self.specifyuser
        )
        response = self.client.post(
            self.url,
            data=json.dumps({
                "name": "Folder", "icon": "svg:star",
                "iconColor": "#123abc",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        folder_id = response.json()["id"]
        response = self.client.put(
            f"{self.url}{folder_id}/",
            data=json.dumps({
                "name": " Renamed ", "parentId": parent.id,
                "icon": "svg:star", "iconColor": "#abcdef",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        folder = stored_query_models.QueryFolder.objects.get(pk=folder_id)
        self.assertEqual(
            (folder.name, folder.parent_id, folder.icon, folder.icon_color),
            ("Renamed", parent.id, "svg:star", "#abcdef"),
        )
        listing = self.client.get(self.url).json()["folders"]
        self.assertEqual(
            next(item for item in listing if item["id"] == folder_id),
            response.json(),
        )
        response = self.client.put(
            f"{self.url}{folder_id}/",
            data=json.dumps({"name": "Renamed", "parentId": None}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        folder.refresh_from_db()
        self.assertIsNone(folder.icon)
        self.assertIsNone(folder.icon_color)

    def test_renaming_without_reparenting_skips_descendant_traversal(self):
        parent = stored_query_models.QueryFolder.objects.create(
            name="Parent", owner=self.specifyuser
        )
        folder = stored_query_models.QueryFolder.objects.create(
            name="Folder", owner=self.specifyuser, parent=parent
        )
        with patch(
            "specifyweb.backend.stored_queries.folder_sharing.descendants"
        ) as descendants:
            response = self.client.put(
                f"{self.url}{folder.id}/",
                data=json.dumps({"name": "Renamed", "parentId": parent.id}),
                content_type="application/json",
            )

        self.assertEqual(response.status_code, 200, response.content)
        descendants.assert_not_called()

    def test_rejects_invalid_appearance_cycles_and_foreign_parents(self):
        parent = stored_query_models.QueryFolder.objects.create(
            name="Parent", owner=self.specifyuser
        )
        child = stored_query_models.QueryFolder.objects.create(
            name="Child", owner=self.specifyuser, parent=parent
        )
        other_user = models.Specifyuser.objects.create(
            name="other_icon_folder_owner", password="unusable"
        )
        foreign = stored_query_models.QueryFolder.objects.create(
            name="Foreign", owner=other_user
        )
        other_section = stored_query_models.QueryFolder.objects.create(
            name="Other section", owner=self.specifyuser, section="shared"
        )
        url = f"{self.url}{parent.id}/"
        for data in (
            {"parentId": parent.id}, {"parentId": child.id},
            {"parentId": foreign.id}, {"parentId": other_section.id},
            {"icon": "notSvg"},
            {"iconColor": "red"}, {"iconColor": "#12345"},
        ):
            with self.subTest(data=data):
                response = self.client.put(
                    url, data=json.dumps({"name": "Parent", **data}),
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 400, response.content)
        response = self.client.post(
            self.url, data=json.dumps({"name": "Invalid", "iconColor": "red"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400, response.content)


class QueryFolderMoveTests(SharedQueryFixture, ApiTests):
    def setUp(self):
        super().setUp()
        self.client.cookies["collection"] = str(self.collection.id)
        self.move_url = f"/stored_query/query/{self.query.id}/folder/"
        self.collection_url = "/api/specify/spquery/"

    def _list_queries(self, client, section, folder=None, **filters):
        params = {
            "domainfilter": "false",
            "query_folder_section": section,
            "limit": 0,
            **filters,
        }
        if folder is not None:
            params["query_folder_id"] = folder.id
        response = client.get(self.collection_url, params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def _move(self, client, folder):
        return client.post(
            self.move_url,
            data=json.dumps({"folderId": folder.id, "sourceSharing": None, "destinationSharing": None}),
            content_type="application/json",
        )

    def test_moves_and_reassigns_query_without_changing_definition(self):
        parent = stored_query_models.QueryFolder.objects.create(
            name="Parent", owner=self.specifyuser
        )
        nested = stored_query_models.QueryFolder.objects.create(
            name="Nested", owner=self.specifyuser, parent=parent
        )
        other_query = models.Spquery.objects.create(
            name="Another query",
            contextname=self.query.contextname,
            contexttableid=self.query.contexttableid,
            specifyuser=self.specifyuser,
        )
        version = self.query.version
        for folder in (parent, nested, nested):
            response = self._move(self.client, folder)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(
                response.json(),
                {"queryId": self.query.id, "folderId": folder.id, "section": "personal"},
            )

        membership = stored_query_models.QueryFolderMembership.objects.get(
            owner=self.specifyuser, query=self.query, section="personal"
        )
        self.assertEqual(membership.folder_id, nested.id)
        self.assertEqual(stored_query_models.QueryFolderMembership.objects.count(), 1)
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)

        main = self._list_queries(
            self.client, "personal", limit=1, orderby="name",
            specifyuser=self.specifyuser.id, share_grants__isnull="true",
        )
        self.assertEqual(main["meta"]["total_count"], 1)
        self.assertEqual([query["id"] for query in main["objects"]], [other_query.id])
        nested_list = self._list_queries(self.client, "personal", nested)
        self.assertEqual([query["id"] for query in nested_list["objects"]], [self.query.id])
        self.assertEqual(self._list_queries(self.client, "personal", parent)["objects"], [])
        self.assertEqual(
            self._list_queries(self.client, "personal", nested, name__icontains="missing")["objects"],
            [],
        )
        self.assertEqual(
            self._list_queries(self.client, "personal", nested, offset=1)["objects"], []
        )
        # Without the organizer parameters, existing API clients still receive every query.
        response = self.client.get(self.collection_url, {"domainfilter": "false", "limit": 0})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn(self.query.id, [query["id"] for query in response.json()["objects"]])

    def test_shared_query_organization_is_private_and_respects_revoked_access(self):
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        owner_folder = stored_query_models.QueryFolder.objects.create(
            name="Owner folder", owner=self.specifyuser, section="sharing"
        )
        recipient_folder = stored_query_models.QueryFolder.objects.create(
            name="Recipient folder", owner=self.recipient, section="shared"
        )
        recipient_client = self._recipient_client()
        version = self.query.version
        response = self._move(recipient_client, recipient_folder)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            self._list_queries(recipient_client, "shared", share_grants__recipient=self.recipient.id)["objects"],
            [],
        )
        self.assertEqual(
            [query["id"] for query in self._list_queries(
                self.client, "sharing", specifyuser=self.specifyuser.id,
                share_grants__isnull="false",
            )["objects"]],
            [self.query.id],
        )
        self.assertEqual(self._move(self.client, owner_folder).status_code, 200)
        self.assertEqual(
            [query["id"] for query in self._list_queries(
                recipient_client, "shared", recipient_folder
            )["objects"]],
            [self.query.id],
        )
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)
        self.assertTrue(SpqueryShare.objects.filter(pk=grant.id).exists())
        self.assertEqual(stored_query_models.QueryFolderMembership.objects.count(), 2)

        grant.delete()
        self.assertEqual(
            self._list_queries(recipient_client, "shared", recipient_folder)["objects"], []
        )
        self.assertEqual(self._move(recipient_client, recipient_folder).status_code, 404)

    def test_move_to_shared_main_list_only_removes_recipient_membership(self):
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        owner_folder = stored_query_models.QueryFolder.objects.create(
            name="Owner folder", owner=self.specifyuser, section="sharing"
        )
        owner_membership = stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser,
            query=self.query,
            section="sharing",
            folder=owner_folder,
        )
        recipient_folder = stored_query_models.QueryFolder.objects.create(
            name="Recipient folder", owner=self.recipient, section="shared"
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.recipient,
            query=self.query,
            section="shared",
            folder=recipient_folder,
        )
        second_recipient = models.Specifyuser.objects.create(
            name=f"second_recipient{self.collection.id}",
            password="unusable",
            isloggedin=False,
            isloggedinreport=False,
        )
        second_grant = SpqueryShare.objects.create(
            collection=self.collection,
            query=self.query, recipient=second_recipient
        )
        second_recipient_folder = stored_query_models.QueryFolder.objects.create(
            name="Second recipient folder",
            owner=second_recipient,
            section="shared",
        )
        second_recipient_membership = (
            stored_query_models.QueryFolderMembership.objects.create(
                owner=second_recipient,
                query=self.query,
                section="shared",
                folder=second_recipient_folder,
            )
        )
        recipient_client = self._recipient_client()
        original_name = self.query.name
        original_version = self.query.version

        response = recipient_client.post(
            self.move_url,
            data=json.dumps({"folderId": None, "section": "shared"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            response.json(),
            {"queryId": self.query.id, "folderId": None, "section": "shared"},
        )
        self.assertFalse(
            stored_query_models.QueryFolderMembership.objects.filter(
                owner=self.recipient, query=self.query, section="shared"
            ).exists()
        )
        self.assertTrue(
            stored_query_models.QueryFolderMembership.objects.filter(
                pk=owner_membership.pk,
                owner=self.specifyuser,
                query=self.query,
                section="sharing",
            ).exists()
        )
        second_recipient_membership.refresh_from_db()
        self.assertEqual(
            second_recipient_membership.folder_id,
            second_recipient_folder.id,
        )
        self.assertEqual(
            [query["id"] for query in self._list_queries(
                recipient_client,
                "shared",
                share_grants__recipient=self.recipient.id,
            )["objects"]],
            [self.query.id],
        )
        self.assertEqual(
            self._list_queries(
                recipient_client, "shared", recipient_folder
            )["objects"],
            [],
        )
        self.query.refresh_from_db()
        self.assertEqual(self.query.name, original_name)
        self.assertEqual(self.query.version, original_version)
        self.assertEqual(self.query.specifyuser_id, self.specifyuser.id)
        self.assertCountEqual(
            list(self.query.share_grants.values_list("pk", flat=True)),
            [grant.pk, second_grant.pk],
        )

    def test_shared_query_move_rechecks_access_after_locking(self):
        recipient_client = self._recipient_client()
        original_folder = stored_query_models.QueryFolder.objects.create(
            name="Original", owner=self.recipient, section="shared"
        )
        destination = stored_query_models.QueryFolder.objects.create(
            name="Destination", owner=self.recipient, section="shared"
        )
        membership = stored_query_models.QueryFolderMembership.objects.create(
            owner=self.recipient, query=self.query, section="shared", folder=original_folder
        )
        select_for_update = models.Spquery.objects.select_for_update

        def revoke_before_lock():
            self.query.share_grants.all().delete()
            return select_for_update()

        self.query.share_grants.create(collection=self.collection, recipient=self.recipient)
        with patch.object(models.Spquery.objects, "select_for_update", side_effect=revoke_before_lock):
            response = self._move(recipient_client, destination)
        self.assertEqual(response.status_code, 404, response.content)
        membership.refresh_from_db()
        self.assertEqual(membership.folder_id, original_folder.id)

        group = stored_query_models.QueryFolder.objects.create(
            name="Shared by owner", owner=self.specifyuser, sharing_group="everyone"
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=self.query, section="personal",
            folder=group, sharing_folder=group,
        )
        self.query.share_grants.get_or_create(collection=self.collection, recipient=self.recipient)
        with patch.object(models.Spquery.objects, "select_for_update", side_effect=revoke_before_lock):
            response = self._move(recipient_client, destination)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(self.query.share_grants.exists())
        membership.refresh_from_db()
        self.assertEqual(membership.folder_id, destination.id)

    def test_rejects_foreign_folders_wrong_sections_and_invalid_input(self):
        foreign_folder = stored_query_models.QueryFolder.objects.create(
            name="Private", owner=self.recipient
        )
        wrong_section = stored_query_models.QueryFolder.objects.create(
            name="Sharing", owner=self.specifyuser, section="sharing"
        )
        for folder in (foreign_folder, wrong_section):
            response = self._move(self.client, folder)
            self.assertEqual(response.status_code, 400, response.content)
        for body in (
            "invalid JSON", "[]", "{}",
            *[json.dumps({"folderId": value}) for value in (None, True, 0, -1, "1", [])],
            json.dumps({"folderId": None, "section": "personal"}),
            json.dumps({"folderId": None, "section": "sharing"}),
            json.dumps({"folderId": None, "section": "shared"}),
        ):
            response = self.client.post(
                self.move_url, data=body, content_type="application/json"
            )
            self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(stored_query_models.QueryFolderMembership.objects.exists())

        for params in (
            {"query_folder_section": "invalid"},
            {"query_folder_id": foreign_folder.id},
            {"query_folder_section": "personal", "query_folder_id": foreign_folder.id},
            {"query_folder_section": "personal", "query_folder_id": wrong_section.id},
            {"query_folder_section": "personal", "query_folder_id": "-1"},
        ):
            response = self.client.get(self.collection_url, params)
            self.assertEqual(response.status_code, 400, response.content)


class UnifiedOwnedQueriesTests(SharedQueryFixture, ApiTests):
    def setUp(self):
        super().setUp()
        self.client.cookies["collection"] = str(self.collection.id)
        self.personal = stored_query_models.QueryFolder.objects.create(
            name="Personal", owner=self.specifyuser
        )
        self.old_folder = stored_query_models.QueryFolder.objects.create(
            name="Old sharing folder", owner=self.specifyuser, section="sharing"
        )
        self.group = stored_query_models.QueryFolder.objects.create(
            name="Group", owner=self.specifyuser, sharing_group="everyone"
        )
        self.group_query = models.Spquery.objects.create(
            name="Group query", contextname=self.query.contextname,
            contexttableid=self.query.contexttableid, specifyuser=self.specifyuser,
        )
        self.group_membership = stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=self.group_query, section="personal",
            folder=self.group, sharing_folder=self.group,
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=self.query, section="sharing", folder=self.old_folder,
        )
        self.grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)

    def _owned(self, folder=None):
        params = {
            "domainfilter": "false", "limit": 0, "query_folder_section": "personal",
            "query_sharing": "owned", "query_archive": "false",
        }
        if folder is not None:
            params["query_folder_id"] = folder.id
        response = self.client.get("/api/specify/spquery/", params)
        self.assertEqual(response.status_code, 200, response.content)
        return {query["id"] for query in response.json()["objects"]}

    def test_owned_queries_include_individual_and_folder_shares(self):
        received = models.Spquery.objects.create(
            name="Received", contextname=self.query.contextname,
            contexttableid=self.query.contexttableid, specifyuser=self.recipient,
        )
        SpqueryShare.objects.create(collection=self.collection, query=received, recipient=self.specifyuser)
        self.assertEqual(self._owned(), {self.query.id})
        self.assertEqual(self._owned(self.group), {self.group_query.id})
        response = self.client.get("/stored_query/shared-owned/")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertCountEqual(response.json()["queryIds"], [self.query.id, self.group_query.id])

        self.grant.delete()
        self.assertCountEqual(
            self.client.get("/stored_query/shared-owned/").json()["queryIds"],
            [self.group_query.id],
        )

    def test_move_individually_shared_query_preserves_or_confirms_grants(self):
        url = f"/stored_query/query/{self.query.id}/folder/"
        def move(folder, **extra):
            return self.client.post(
                url, data=json.dumps({"folderId": folder.id, "sourceSharing": None,
                                     "destinationSharing": sharing_state(self.group) if folder == self.group else None, **extra}),
                content_type="application/json",
            )

        self.assertEqual(move(self.personal).status_code, 200)
        self.assertTrue(SpqueryShare.objects.filter(pk=self.grant.id).exists())
        self.assertEqual(self._owned(self.personal), {self.query.id})
        review = move(self.group, overwrite=True)
        self.assertEqual(review.status_code, 409)
        self.query.share_grants.create(collection=self.collection, recipient=self.specifyuser)
        refreshed = move(self.group, overwrite=True, overwriteRevision=review["X-Overwrite-Revision"])
        self.assertEqual(refreshed.status_code, 409)
        self.assertTrue(SpqueryShare.objects.filter(pk=self.grant.id).exists())
        self.assertEqual(move(self.group, overwrite=True, overwriteRevision=refreshed["X-Overwrite-Revision"]).status_code, 200)
        self.assertFalse(SpqueryShare.objects.filter(pk=self.grant.id).exists())
        self.assertEqual(self._owned(self.group), {self.query.id, self.group_query.id})
        membership = stored_query_models.QueryFolderMembership.objects.get(
            owner=self.specifyuser, query=self.query, section="personal"
        )
        self.assertEqual(membership.sharing_folder_id, self.group.id)


class QueryFolderSharingTests(SharedQueryFixture, ApiTests):
    def setUp(self):
        super().setUp()
        self.client.cookies["collection"] = str(self.collection.id)
        self.parent = stored_query_models.QueryFolder.objects.create(
            name="Parent", owner=self.specifyuser
        )
        self.child = stored_query_models.QueryFolder.objects.create(
            name="Child", owner=self.specifyuser, parent=self.parent
        )
        self.other = stored_query_models.QueryFolder.objects.create(
            name="Other", owner=self.specifyuser
        )
        self.membership = stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=self.query, section="personal", folder=self.child
        )
        self.folder_url = f"/stored_query/folders/{self.parent.id}/sharing/"

    def test_transfer_owner_list_matches_shared_folder_audience(self):
        url = f"/stored_query/folders/{self.parent.id}/ownership/"
        self.assertEqual(self._share("collection").status_code, 400)
        self.assertEqual(self._share_scope("collection", self.collection.id).status_code, 200)
        UserPolicy.objects.create(
            specifyuser=self.recipient,
            resource="/querybuilder/folder_ownership",
            action="transfer",
        )
        self.assertEqual(self._recipient_client().get(url).json()["users"], [])

        self._grant_recipient(CollectionAccessPT.resource, CollectionAccessPT.access.action())
        users = self._recipient_client().get(url).json()["users"]
        self.assertIn(self.recipient.id, {user["id"] for user in users})

        self.assertEqual(self._share("admins").status_code, 200)
        self.assertEqual(self._recipient_client().get(url).json()["users"], [])

    def test_received_folder_shows_owner_and_transfer_requires_its_own_permission(self):
        self.assertEqual(self._share("everyone").status_code, 200)
        recipient_client = self._recipient_client()
        listing = recipient_client.get("/stored_query/folders/").json()
        self.assertFalse(listing["canTransferFolderOwnership"])
        self.assertEqual(
            {folder["ownerName"] for folder in listing["folders"] if folder.get("isReceived")},
            {self.specifyuser.name},
        )

        url = f"/stored_query/folders/{self.child.id}/ownership/"
        transfer = {"expectedOwnerId": self.specifyuser.id, "ownerId": self.recipient.id}
        self.assertEqual(
            recipient_client.post(url, transfer, content_type="application/json").status_code,
            403,
        )
        UserPolicy.objects.create(
            specifyuser=self.recipient, resource="/querybuilder/folder_ownership",
            action="transfer",
        )
        options = recipient_client.get(url)
        self.assertEqual(options.status_code, 200, options.content)
        self.assertIn(self.recipient.id, {user["id"] for user in options.json()["users"]})

        grandchild = stored_query_models.QueryFolder.objects.create(
            name="Grandchild", owner=self.specifyuser, parent=self.child,
        )
        self.membership.folder = grandchild
        self.membership.save(update_fields=["folder"])
        response = recipient_client.post(url, transfer, content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        for obj in (self.parent, self.child, grandchild, self.membership, self.query):
            obj.refresh_from_db()
        self.assertEqual(self.parent.owner_id, self.specifyuser.id)
        self.assertEqual(self.child.owner_id, self.recipient.id)
        self.assertIsNone(self.child.parent_id)
        self.assertEqual(self.child.sharing_group, "everyone")
        self.assertEqual(grandchild.parent_id, self.child.id)
        self.assertEqual(grandchild.owner_id, self.recipient.id)
        self.assertEqual(self.membership.owner_id, self.recipient.id)
        self.assertEqual(self.membership.sharing_folder_id, self.child.id)
        self.assertEqual(self.query.specifyuser_id, self.recipient.id)
        self.assertEqual(
            recipient_client.post(url, transfer, content_type="application/json").status_code,
            409,
        )

    def _expected_sharing(self, url=None, overwrite=False):
        response = self.client.get(url or self.folder_url)
        self.assertEqual(response.status_code, 200, response.content)
        settings = response.json()
        return {
            "expectedSharingGroup": settings["sharingGroup"],
            "expectedSharingScopeId": settings["sharingScopeId"],
            **({"overwriteRevision": settings["overwriteRevision"]} if overwrite else {}),
        }

    def _share(self, group, overwrite=False, url=None, expected=None):
        url = url or self.folder_url
        return self.client.put(
            url,
            data={
                "sharingGroup": group,
                "overwrite": overwrite,
                **(self._expected_sharing(url, overwrite=overwrite) if expected is None else expected),
            },
            content_type="application/json",
        )

    def _share_scope(self, group, scope_id, overwrite=False):
        return self.client.put(
            self.folder_url,
            data={
                "sharingGroup": group,
                "sharingScopeId": scope_id,
                "overwrite": overwrite,
                **self._expected_sharing(overwrite=overwrite),
            },
            content_type="application/json",
        )

    def _revoke(self, expected=None):
        return self.client.delete(
            self.folder_url,
            data=self._expected_sharing() if expected is None else expected,
            content_type="application/json",
        )

    def test_stale_folder_sharing_edits_and_revocations_preserve_current_sharing(self):
        unshared = {"expectedSharingGroup": None, "expectedSharingScopeId": None}
        self.assertEqual(self._share("everyone", expected=unshared).status_code, 200)
        shared = {"expectedSharingGroup": "everyone", "expectedSharingScopeId": None}
        self.assertEqual(self._share_scope("collection", self.collection.id).status_code, 200)
        settings = self.client.get(self.folder_url).json()
        self.assertEqual(settings["sharingGroup"], "collection")
        self.assertEqual(settings["sharingScopeId"], self.collection.id)
        edited = {
            "expectedSharingGroup": "collection",
            "expectedSharingScopeId": self.collection.id,
        }
        self.query.refresh_from_db()
        version = self.query.version

        self.assertEqual(self._revoke(expected=shared).status_code, 409)
        self.assertEqual(
            self._revoke(expected={**edited, "expectedSharingScopeId": None}).status_code,
            409,
        )
        self.assertEqual(self._share("admins", expected=shared).status_code, 409)
        self.assertEqual(self._share("admins", expected=unshared).status_code, 409)
        self.assertEqual(self.client.get(self.folder_url).json(), settings)
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.parent.id)
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)

        self.assertEqual(self._revoke(expected=edited).status_code, 200)
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        for stale in (shared, edited):
            self.assertEqual(
                self._share("admins", overwrite=True, expected=stale).status_code, 409
            )
        self.membership.refresh_from_db()
        self.assertIsNone(self.membership.sharing_folder_id)
        self.assertTrue(SpqueryShare.objects.filter(pk=grant.pk).exists())
        self.assertIsNone(self.client.get(self.folder_url).json()["sharingGroup"])
        self.assertEqual(
            self._share("admins", overwrite=True).status_code, 200
        )

    def test_overwrite_requires_confirmation_for_the_current_direct_grants(self):
        original_grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        reviewed = self._expected_sharing(overwrite=True)
        self.assertIsNotNone(reviewed["overwriteRevision"])
        self.assertEqual(
            self._share("everyone", overwrite=True, expected=self._expected_sharing()).status_code,
            409,
        )

        added_grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.specifyuser)
        self.assertEqual(self._share("everyone", overwrite=True, expected=reviewed).status_code, 409)
        self.assertCountEqual(
            self.query.share_grants.values_list("pk", flat=True),
            [original_grant.pk, added_grant.pk],
        )
        self.membership.refresh_from_db()
        self.assertIsNone(self.membership.sharing_folder_id)
        refreshed = self._expected_sharing(overwrite=True)
        self.assertIsNone(refreshed["expectedSharingGroup"])
        self.assertNotEqual(refreshed["overwriteRevision"], reviewed["overwriteRevision"])

        self.query.share_grants.all().delete()
        self.assertEqual(self._share("everyone", overwrite=True, expected=refreshed).status_code, 409)
        SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        refreshed = self._expected_sharing(overwrite=True)
        self.assertEqual(self._share("everyone", overwrite=True, expected=refreshed).status_code, 200)
        self.assertFalse(self.query.share_grants.exists())

    def test_folder_sharing_writes_require_the_expected_sharing_state(self):
        self.assertEqual(self._share("everyone").status_code, 200)
        for method in (self.client.put, self.client.delete):
            with self.subTest(method=method.__name__):
                response = method(
                    self.folder_url, data={"sharingGroup": "admins"},
                    content_type="application/json",
                )
                self.assertEqual(response.status_code, 400)
        self.parent.refresh_from_db()
        self.assertEqual(self.parent.sharing_group, "everyone")

    def test_sharing_folder_excludes_archived_queries(self):
        recipient_client = self._recipient_client()
        active_query = models.Spquery.objects.create(
            name="Active query", contextname=self.query.contextname,
            contexttableid=self.query.contexttableid, specifyuser=self.specifyuser,
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=active_query, section="personal", folder=self.child
        )
        self.assertEqual(
            self.client.post(f"/stored_query/query/{self.query.id}/archive/").status_code,
            200,
        )
        self.assertEqual(self._share("everyone").status_code, 200)
        self.membership.refresh_from_db()
        self.assertIsNone(self.membership.sharing_folder_id)
        self.assertEqual(
            recipient_client.get(f"/api/specify/spquery/{self.query.id}/").status_code,
            404,
        )
        self.assertEqual(
            recipient_client.get(f"/api/specify/spquery/{active_query.id}/").status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/stored_query/query/{self.query.id}/restore/").status_code,
            200,
        )

    def test_moving_folder_under_shared_folder_excludes_archived_queries(self):
        self.assertEqual(
            self.client.post(f"/stored_query/query/{self.query.id}/archive/").status_code,
            200,
        )
        self.assertEqual(
            self._share("everyone", url=f"/stored_query/folders/{self.other.id}/sharing/").status_code,
            200,
        )
        response = self.client.put(
            f"/stored_query/folders/{self.parent.id}/",
            data=json.dumps({
                "name": "Parent", "parentId": self.other.id,
                "confirmSharing": True, "previousSharingId": None,
                "newSharingId": self.other.id, "newSharingGroup": "everyone",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.membership.refresh_from_db()
        self.assertIsNone(self.membership.sharing_folder_id)
        self.assertEqual(
            self.client.post(f"/stored_query/query/{self.query.id}/restore/").status_code,
            200,
        )

    def test_owner_can_move_query_within_or_out_of_shared_folder(self):
        from specifyweb.backend.permissions.models import UserPolicy

        self.assertEqual(self._share("everyone").status_code, 200)
        UserPolicy.objects.filter(
            specifyuser=self.specifyuser, collection=None, resource="%", action="%"
        ).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource="/table/spquery", action="read",
        )
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource="/system/sp7/collection", action="access",
        )
        response = self.client.post(
            f"/stored_query/query/{self.query.id}/folder/",
            data=json.dumps({"folderId": self.parent.id, "sourceSharing": sharing_state(self.parent), "destinationSharing": sharing_state(self.parent)}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.folder_id, self.parent.id)
        self.assertEqual(self.membership.sharing_folder_id, self.parent.id)
        response = self.client.post(
            f"/stored_query/query/{self.query.id}/folder/",
            data=json.dumps({"folderId": self.other.id, "sourceSharing": sharing_state(self.parent), "destinationSharing": None}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)

    def test_query_move_checks_both_audiences_before_writing(self):
        self.assertEqual(self._share("everyone").status_code, 200)
        self.other.sharing_group = "collection"
        self.other.sharing_scope_id = self.collection.id
        self.other.save()
        url = f"/stored_query/query/{self.query.id}/folder/"
        move = {"folderId": self.other.id, "sourceSharing": sharing_state(self.parent),
                "destinationSharing": sharing_state(self.other, "collection", self.collection.id)}
        for stale in ({"sourceSharing": None}, {"sourceSharing": sharing_state(self.parent, "admins")},
                      {"destinationSharing": sharing_state(self.other, "collection", self.collection.id + 1)}):
            response = self.client.post(url, data={**move, **stale}, content_type="application/json")
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response["X-Source-Sharing-Id"], str(self.parent.id))
            self.membership.refresh_from_db()
            self.assertEqual(self.membership.folder_id, self.child.id)
        response = self.client.post(url, data=move, content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.other.id)

    def test_delegated_permissions_are_checked_at_the_audience_scope(self):
        from specifyweb.backend.permissions.models import UserPolicy

        UserPolicy.objects.filter(
            specifyuser=self.specifyuser, collection=None, resource="%", action="%"
        ).delete()
        for resource, action in (
            ("/system/sp7/collection", "access"),
            ("/querybuilder/folder", "share_collection"),
            ("/querybuilder/folder_audience", "share_institution"),
        ):
            UserPolicy.objects.create(
                specifyuser=self.specifyuser, collection=self.collection,
                resource=resource, action=action,
            )

        self.assertEqual(self._share("everyone").status_code, 403)
        self.assertEqual(self._share_scope("collection", self.collection.id).status_code, 200)
        UserPolicy.objects.filter(
            specifyuser=self.specifyuser, resource="/querybuilder/folder"
        ).delete()
        self.assertEqual(self._revoke().status_code, 200)

        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=None,
            resource="/querybuilder/folder_audience", action="share_institution",
        )
        self.assertEqual(self._share_scope("division", self.division.id).status_code, 403)
        self.assertEqual(self._share("everyone").status_code, 200)

    def test_scoped_sharing_requires_an_existing_scope(self):
        self.assertEqual(self._share("collection").status_code, 400)
        self.assertEqual(
            self._share_scope("division", self.division.id + 999).status_code, 400
        )
        self.assertEqual(
            self._share_scope("collection", self.division.id + 999).status_code, 400
        )
        self.parent.refresh_from_db()
        self.assertIsNone(self.parent.sharing_group)

    def test_scoped_sharing_follows_collection_access(self):
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        visible = lambda: filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), self.recipient.id
        ).exists()
        scopes = (
            ("collection", self.collection.id),
            ("discipline", self.discipline.id),
            ("division", self.division.id),
        )
        for group, scope_id in scopes:
            response = self._share_scope(group, scope_id)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(
                response.json(),
                {"sharingGroup": group, "sharingScopeId": scope_id},
            )
            self.assertFalse(visible())
            self.assertEqual(self._revoke().status_code, 200)

        # Grants the recipient access to self.collection.
        self._recipient_client()
        for group, scope_id in scopes:
            self.assertEqual(self._share_scope(group, scope_id).status_code, 200)
            self.assertTrue(visible())
            self.assertEqual(self._revoke().status_code, 200)
            self.assertFalse(visible())

        other_division = models.Division.objects.create(
            institution=self.institution, name="Other division"
        )
        self.assertEqual(
            self._share_scope("division", other_division.id).status_code, 200
        )
        self.assertFalse(visible())

    def test_folder_listing_reports_sharing_scope(self):
        self.assertEqual(
            self._share_scope("collection", self.collection.id).status_code, 200
        )
        response = self.client.get("/stored_query/folders/")
        self.assertEqual(response.status_code, 200, response.content)
        folder = next(
            item for item in response.json()["folders"]
            if item["id"] == self.parent.id
        )
        self.assertEqual(folder["sharingGroup"], "collection")
        self.assertEqual(folder["sharingScopeId"], self.collection.id)
        self.assertEqual(folder["sharingScopeName"], self.collection.collectionname)

    def test_edit_sharing_changes_access_without_revoke(self):
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        recipient_client = self._recipient_client()
        visible = lambda: filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), self.recipient.id
        ).exists()
        self.assertEqual(self._share("everyone").status_code, 200)
        self.assertTrue(visible())
        self.query.refresh_from_db()
        original_version = self.query.version

        response = self._share("admins")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(visible())
        self.assertEqual(
            recipient_client.get(f"/api/specify/spquery/{self.query.id}/").status_code,
            200,
        )
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.parent.id)
        self.query.refresh_from_db()
        self.assertGreater(self.query.version, original_version)

        response = self._share_scope("collection", self.collection.id)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(visible())
        self.parent.refresh_from_db()
        self.assertEqual(self.parent.sharing_scope_id, self.collection.id)

    def test_edit_preserves_overlap_and_overwrite_checks(self):
        self.assertEqual(self._share("everyone").status_code, 200)
        child_url = f"/stored_query/folders/{self.child.id}/sharing/"
        self.assertEqual(self._share("admins", url=child_url).status_code, 409)

        SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        self.assertEqual(self._share("admins").status_code, 409)
        self.parent.refresh_from_db()
        self.assertEqual(self.parent.sharing_group, "everyone")
        self.assertTrue(self.query.share_grants.exists())
        self.assertEqual(self._share("admins", overwrite=True).status_code, 200)
        self.assertFalse(self.query.share_grants.exists())
        self.assertEqual(self._revoke().status_code, 200)
        self.assertEqual(self._share("everyone", url=child_url).status_code, 200)
        self.assertEqual(self._share("admins").status_code, 409)

    def test_nested_sharing_overwrites_grants_and_tracks_new_users_and_moves(self):
        SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        self.assertTrue(self.client.get(self.folder_url).json()["hasSharedQueries"])
        self.assertEqual(self._share("everyone").status_code, 409)
        self.assertTrue(self.query.share_grants.exists())
        self.assertEqual(self._share("everyone", True).status_code, 200)
        self.assertFalse(self.query.share_grants.exists())
        recipient_client = self._recipient_client()
        self.assertEqual(recipient_client.get(f"/api/specify/spquery/{self.query.id}/").status_code, 200)
        for client, section, folder_id in (
            (self.client, "personal", self.child.id),
            (self.client, "sharing", None),
            (recipient_client, "shared", None),
        ):
            params = {
                "domainfilter": "false", "limit": 0,
                "query_folder_section": section, "query_sharing": section,
            }
            if folder_id is not None:
                params["query_folder_id"] = folder_id
            response = client.get("/api/specify/spquery/", params)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertIn(self.query.id, [query["id"] for query in response.json()["objects"]])

        later = models.Specifyuser.objects.create(
            name="later_folder_recipient", password="unusable",
            isloggedin=False, isloggedinreport=False,
        )
        from specifyweb.backend.stored_queries.access import filter_queries_for_user
        self.assertTrue(filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), later.id
        ).exists())
        self.assertEqual(self.client.delete(self.url).status_code, 409)
        self.assertEqual(self._share(
            "admins", url=f"/stored_query/folders/{self.child.id}/sharing/"
        ).status_code, 409)
        response = self.client.post(
            f"/stored_query/query/{self.query.id}/folder/",
            data=json.dumps({"folderId": self.other.id, "sourceSharing": sharing_state(self.parent), "destinationSharing": None}), content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), later.id
        ).exists())
        response = self.client.post(
            f"/stored_query/query/{self.query.id}/folder/",
            data=json.dumps({"folderId": self.child.id, "sourceSharing": None, "destinationSharing": sharing_state(self.parent)}), content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), later.id
        ).exists())
        self.assertEqual(self._revoke().status_code, 200)
        self.assertFalse(filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), later.id
        ).exists())

    def test_admin_group_follows_admin_policy_and_revokes_on_removal(self):
        from specifyweb.backend.permissions.models import UserPolicy
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        self.assertEqual(self._share("admins").status_code, 200)
        visible = lambda: filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), self.recipient.id
        ).exists()
        self.assertFalse(visible())
        policy = UserPolicy.objects.create(
            specifyuser=self.recipient, collection=None, resource="%", action="%"
        )
        self.assertTrue(visible())
        policy.delete()
        self.assertFalse(visible())
        self.assertEqual(self._revoke().status_code, 200)
        self.membership.refresh_from_db()
        self.assertIsNone(self.membership.sharing_folder_id)

    def test_non_owner_cannot_share_folder(self):
        from specifyweb.backend.permissions.models import UserPolicy

        recipient_client = self._recipient_client()
        response = recipient_client.put(
            self.folder_url, data=json.dumps({"sharingGroup": "everyone"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        UserPolicy.objects.create(
            specifyuser=self.recipient, collection=None, resource="%", action="%"
        )
        response = recipient_client.put(
            self.folder_url, data=json.dumps({"sharingGroup": "everyone"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        self.parent.refresh_from_db()
        self.assertIsNone(self.parent.sharing_group)

    def test_move_folder_confirms_and_updates_inherited_sharing(self):
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        self.assertEqual(
            self._share("everyone", url=f"/stored_query/folders/{self.other.id}/sharing/").status_code,
            200,
        )
        url = f"/stored_query/folders/{self.parent.id}/"
        data = {"name": "Parent", "parentId": self.other.id}
        response = self.client.put(url, data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 409)
        self.assertTrue(self.query.share_grants.exists())
        self.query.refresh_from_db()
        version = self.query.version
        data.update({
            "confirmSharing": True, "previousSharingId": None,
            "newSharingId": self.other.id,
            "newSharingGroup": "admins",
        })
        response = self.client.put(url, data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 409)
        self.assertTrue(self.query.share_grants.exists())
        data["newSharingGroup"] = "everyone"
        response = self.client.put(url, data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 409)
        self.assertTrue(self.query.share_grants.exists())
        self.parent.refresh_from_db()
        self.membership.refresh_from_db()
        self.query.refresh_from_db()
        self.assertIsNone(self.parent.parent_id)
        self.assertIsNone(self.membership.sharing_folder_id)
        self.assertEqual(self.query.version, version)
        data["overwrite"] = True
        data["overwriteRevision"] = response["X-Overwrite-Revision"]
        self.query.share_grants.create(collection=self.collection, recipient=self.specifyuser)
        response = self.client.put(url, data=data, content_type="application/json")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.query.share_grants.count(), 2)
        data["overwriteRevision"] = response["X-Overwrite-Revision"]
        response = self.client.put(url, data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(self.query.share_grants.exists())
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.other.id)
        self.query.refresh_from_db()
        self.assertGreater(self.query.version, version)
        self.assertTrue(filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), self.recipient.id
        ).exists())

        data.update({
            "parentId": None, "previousSharingId": self.other.id,
            "newSharingId": None,
            "previousSharingGroup": "everyone", "newSharingGroup": None,
        })
        response = self.client.put(url, data=json.dumps(data), content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        self.membership.refresh_from_db()
        self.assertIsNone(self.membership.sharing_folder_id)
        self.assertFalse(filter_queries_for_user(
            models.Spquery.objects.filter(pk=self.query.id), self.recipient.id
        ).exists())

    def test_move_folder_without_individual_grants_needs_only_scope_confirmation(self):
        self.assertEqual(
            self._share("everyone", url=f"/stored_query/folders/{self.other.id}/sharing/").status_code,
            200,
        )
        response = self.client.put(
            f"/stored_query/folders/{self.parent.id}/",
            data=json.dumps({
                "name": "Parent", "parentId": self.other.id,
                "confirmSharing": True, "previousSharingId": None,
                "newSharingId": self.other.id, "newSharingGroup": "everyone",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.other.id)

    def test_folder_move_rejects_overlapping_or_stale_sharing(self):
        self.assertEqual(self._share("everyone").status_code, 200)
        self.assertEqual(
            self._share("admins", url=f"/stored_query/folders/{self.other.id}/sharing/").status_code,
            200,
        )
        url = f"/stored_query/folders/{self.parent.id}/"
        response = self.client.put(
            url, data=json.dumps({
                "name": "Parent", "parentId": self.other.id, "confirmSharing": True,
                "previousSharingId": None, "previousSharingGroup": None,
                "previousSharingScopeId": None, "newSharingId": self.other.id,
                "newSharingGroup": "admins", "newSharingScopeId": None,
            }), content_type="application/json",
        )
        self.assertEqual(response.status_code, 409)
        self.parent.refresh_from_db()
        self.assertIsNone(self.parent.parent_id)
        response = self.client.put(
            f"/stored_query/folders/{self.child.id}/",
            data=json.dumps({
                "name": "Child", "parentId": self.other.id, "confirmSharing": True,
                "previousSharingId": None, "previousSharingGroup": "everyone",
                "previousSharingScopeId": None, "newSharingId": self.other.id,
                "newSharingGroup": "admins", "newSharingScopeId": None,
            }), content_type="application/json",
        )
        self.assertEqual(response.status_code, 409)
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.parent.id)

    def test_confirmed_folder_move_checks_both_snapshots_within_same_audience(self):
        destination = stored_query_models.QueryFolder.objects.create(
            name="Destination", owner=self.specifyuser, parent=self.parent
        )
        self.assertEqual(self._share_scope("collection", self.collection.id).status_code, 200)
        url = f"/stored_query/folders/{self.child.id}/"
        move = {"name": self.child.name, "parentId": destination.id}
        confirmed = {
            **move,
            "confirmSharing": True,
            "previousSharingId": self.parent.id,
            "previousSharingGroup": "collection",
            "previousSharingScopeId": self.collection.id,
            "newSharingId": self.parent.id,
            "newSharingGroup": "collection",
            "newSharingScopeId": self.collection.id,
        }
        self.query.refresh_from_db()
        version = self.query.version

        for stale in (
            {"previousSharingGroup": "admins"},
            {"newSharingScopeId": self.collection.id + 1},
        ):
            with self.subTest(stale=stale):
                response = self.client.put(
                    url, data={**confirmed, **stale}, content_type="application/json"
                )
                self.assertEqual(response.status_code, 409, response.content)
                self.child.refresh_from_db()
                self.assertEqual(self.child.parent_id, self.parent.id)

        response = self.client.put(url, data=confirmed, content_type="application/json")
        self.assertEqual(response.status_code, 200, response.content)
        self.child.refresh_from_db()
        self.assertEqual(self.child.parent_id, destination.id)

        response = self.client.put(
            url, data={**move, "parentId": self.parent.id}, content_type="application/json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.child.refresh_from_db()
        self.assertEqual(self.child.parent_id, self.parent.id)
        self.membership.refresh_from_db()
        self.assertEqual(self.membership.sharing_folder_id, self.parent.id)
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)

    def test_owner_can_move_folder_out_of_shared_audience(self):
        from specifyweb.backend.permissions.models import UserPolicy

        self.assertEqual(self._share("everyone").status_code, 200)
        url = f"/stored_query/folders/{self.child.id}/"
        data = {
            "name": "Child", "parentId": None, "confirmSharing": True,
            "previousSharingId": self.parent.id, "previousSharingGroup": "everyone",
            "newSharingId": None,
        }
        recipient_client = self._recipient_client()
        response = recipient_client.put(
            url, data=json.dumps(data), content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)
        UserPolicy.objects.filter(
            specifyuser=self.specifyuser, collection=None, resource="%", action="%"
        ).delete()
        UserPolicy.objects.create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource="/table/spquery", action="read",
        )
        UserPolicy.objects.get_or_create(
            specifyuser=self.specifyuser, collection=self.collection,
            resource="/system/sp7/collection", action="access",
        )
        self.assertFalse(self.specifyuser.is_admin())
        response = self.client.put(
            url, data=json.dumps(data), content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.child.refresh_from_db()
        self.membership.refresh_from_db()
        self.assertIsNone(self.child.parent_id)
        self.assertIsNone(self.membership.sharing_folder_id)


class QueryFavoriteApiTests(SharedQueryFixture, ApiTests):
    def setUp(self):
        super().setUp()
        self.client.cookies["collection"] = str(self.collection.id)
        self.favorite_url = f"/stored_query/query/{self.query.id}/favorite/"
        self.list_url = "/stored_query/favorites/"
        self.collection_url = "/api/specify/spquery/"

    def test_favorites_are_idempotent_persistent_and_independent_of_folders(self):
        folder = stored_query_models.QueryFolder.objects.create(
            name="Favorites source", owner=self.specifyuser
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=self.query, section="personal", folder=folder
        )
        version = self.query.version
        for _ in range(2):
            response = self.client.post(self.favorite_url)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json(), {"queryId": self.query.id})
        self.assertEqual(stored_query_models.QueryFavorite.objects.count(), 1)
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)
        self.assertTrue(
            stored_query_models.QueryFolderMembership.objects.filter(
                query=self.query, folder=folder
            ).exists()
        )
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json(), {"queryIds": [self.query.id]})

        models.Spquery.objects.create(
            name="Not favorited",
            contextname=self.query.contextname,
            contexttableid=self.query.contexttableid,
            specifyuser=self.specifyuser,
        )
        params = {"domainfilter": "false", "query_favorites": "true", "limit": 1}
        response = self.client.get(self.collection_url, params)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["meta"]["total_count"], 1)
        self.assertEqual(
            [query["id"] for query in response.json()["objects"]], [self.query.id]
        )
        for filters in ({"name__icontains": "missing"}, {"offset": 1}):
            response = self.client.get(self.collection_url, {**params, **filters})
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()["objects"], [])

    def test_shared_favorites_are_private_and_respect_visibility(self):
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        recipient_client = self._recipient_client()
        response = recipient_client.post(self.favorite_url)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            self.client.get(self.list_url).json(), {"queryIds": []}
        )
        self.assertEqual(
            recipient_client.get(self.list_url).json(), {"queryIds": [self.query.id]}
        )
        response = self.client.get(self.collection_url, {
            "query_favorites": "true", "domainfilter": "false",
        })
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["objects"], [])
        # Owned and shared queries can coexist in the same user's favorites.
        owned = models.Spquery.objects.create(
            name="Recipient query",
            contextname=self.query.contextname,
            contexttableid=self.query.contexttableid,
            specifyuser=self.recipient,
        )
        response = recipient_client.post(f"/stored_query/query/{owned.id}/favorite/")
        self.assertEqual(response.status_code, 200, response.content)
        response = recipient_client.get(self.collection_url, {
            "query_favorites": "true", "domainfilter": "false", "limit": 0,
        })
        self.assertEqual(response.status_code, 200, response.content)
        self.assertCountEqual(
            [query["id"] for query in response.json()["objects"]],
            [self.query.id, owned.id],
        )
        grant.delete()
        response = recipient_client.get(self.list_url)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json(), {"queryIds": [owned.id]})
        response = recipient_client.get(self.collection_url, {
            "query_favorites": "true", "domainfilter": "false",
        })
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual([query["id"] for query in response.json()["objects"]], [owned.id])
        self.assertEqual(recipient_client.post(self.favorite_url).status_code, 404)

    def test_favorite_rechecks_access_after_locking(self):
        recipient_client = self._recipient_client()
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        select_for_update = models.Spquery.objects.select_for_update

        def revoke_before_lock():
            grant.delete()
            return select_for_update()

        with patch.object(models.Spquery.objects, "select_for_update", side_effect=revoke_before_lock):
            response = recipient_client.post(self.favorite_url)
        self.assertEqual(response.status_code, 404, response.content)
        self.assertFalse(stored_query_models.QueryFavorite.objects.exists())

    def test_rejects_inaccessible_queries_and_invalid_favorite_filters(self):
        recipient_client = self._recipient_client()
        response = recipient_client.post(self.favorite_url)
        self.assertEqual(response.status_code, 404, response.content)
        self.assertFalse(stored_query_models.QueryFavorite.objects.exists())
        for value in ("false", "invalid", ""):
            response = self.client.get(self.collection_url, {"query_favorites": value})
            self.assertEqual(response.status_code, 400, response.content)


    def test_unfavorite_removes_only_the_current_users_bookmark(self):
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        owner_favorite = stored_query_models.QueryFavorite.objects.create(
            owner=self.specifyuser, query=self.query
        )
        stored_query_models.QueryFavorite.objects.create(owner=self.recipient, query=self.query)
        recipient_client = self._recipient_client()
        version = self.query.version
        for _ in range(2):
            response = recipient_client.post(f"/stored_query/query/{self.query.id}/unfavorite/")
            self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            recipient_client.get(self.list_url).json(), {"queryIds": []}
        )
        self.assertTrue(stored_query_models.QueryFavorite.objects.filter(pk=owner_favorite.pk).exists())
        self.assertTrue(SpqueryShare.objects.filter(pk=grant.pk).exists())
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)


class QueryArchiveApiTests(SharedQueryFixture, ApiTests):
    def setUp(self):
        super().setUp()
        self.client.cookies["collection"] = str(self.collection.id)
        self.archive_url = f"/stored_query/query/{self.query.id}/archive/"
        self.collection_url = "/api/specify/spquery/"

    def _list(self, client, archive, **filters):
        response = client.get(self.collection_url, {
            "domainfilter": "false", "query_archive": archive, "limit": 0, **filters,
        })
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_archived_query_cannot_be_shared_individually_or_by_move(self):
        self._recipient_client()
        self.assertEqual(self.client.post(self.archive_url).status_code, 200)
        response = self.client.put(
            self.url,
            data=json.dumps({"recipientIds": [self.recipient.id], "version": self.query.version}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(self.query.share_grants.exists())

        folder = stored_query_models.QueryFolder.objects.create(
            name="Shared", owner=self.specifyuser, sharing_group="everyone"
        )
        response = self.client.post(
            f"/stored_query/query/{self.query.id}/folder/",
            data=json.dumps({"folderId": folder.id, "sourceSharing": None, "destinationSharing": sharing_state(folder)}), content_type="application/json",
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(stored_query_models.QueryFolderMembership.objects.filter(
            query=self.query, sharing_folder=folder
        ).exists())
        self.assertEqual(
            self.client.post(f"/stored_query/query/{self.query.id}/restore/").status_code,
            200,
        )
        response = self.client.put(
            self.url,
            data=json.dumps({"recipientIds": [self.recipient.id], "version": self.query.version}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)

    def test_archives_personal_queries_without_deleting_them(self):
        second_query = models.Spquery.objects.create(
            name="Second personal query",
            contextname=self.query.contextname,
            contexttableid=self.query.contexttableid,
            specifyuser=self.specifyuser,
        )
        folder = stored_query_models.QueryFolder.objects.create(
            name="Source", owner=self.specifyuser, section="personal"
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=second_query, section="personal", folder=folder
        )
        stored_query_models.QueryFavorite.objects.create(owner=self.specifyuser, query=second_query)
        versions = {query.id: query.version for query in (self.query, second_query)}
        for query in (self.query, second_query, second_query):
            response = self.client.post(f"/stored_query/query/{query.id}/archive/")
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json(), {"queryId": query.id})
        self.assertEqual(stored_query_models.QueryArchive.objects.count(), 2)
        for query in (self.query, second_query):
            query.refresh_from_db()
            self.assertEqual(query.version, versions[query.id])
        self.assertFalse(stored_query_models.QueryFavorite.objects.filter(query=second_query).exists())
        self.assertTrue(stored_query_models.QueryFolderMembership.objects.filter(query=second_query).exists())
        response = self.client.post(f"/stored_query/query/{second_query.id}/favorite/")
        self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(stored_query_models.QueryFavorite.objects.filter(query=second_query).exists())
        self.assertEqual(
            self.client.get("/stored_query/favorites/").json(), {"queryIds": []}
        )

        for filters in (
            {"query_folder_section": "personal", "share_grants__isnull": "true"},
            {"query_folder_section": "sharing", "share_grants__isnull": "false"},
            {"query_folder_section": "personal", "query_folder_id": folder.id},
            {"query_favorites": "true"},
        ):
            self.assertEqual(self._list(self.client, "false", **filters)["objects"], [])
        archived = self._list(self.client, "true", limit=1, orderby="id")
        self.assertEqual(archived["meta"]["total_count"], 2)
        self.assertEqual([query["id"] for query in archived["objects"]], [self.query.id])
        page_two = self._list(self.client, "true", limit=1, offset=1, orderby="id")
        self.assertEqual([query["id"] for query in page_two["objects"]], [second_query.id])
        self.assertEqual(
            self._list(self.client, "true", name__icontains="missing")["objects"], []
        )
        # Existing API consumers and direct query access remain unchanged.
        response = self.client.get(self.collection_url, {"domainfilter": "false", "limit": 0})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertCountEqual(
            [query["id"] for query in response.json()["objects"]], [self.query.id, second_query.id]
        )

    def test_neither_owner_nor_recipient_can_archive_a_shared_query(self):
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        stored_query_models.QueryFavorite.objects.create(owner=self.specifyuser, query=self.query)
        stored_query_models.QueryFavorite.objects.create(owner=self.recipient, query=self.query)
        recipient_client = self._recipient_client()
        response = recipient_client.post(self.archive_url)
        self.assertEqual(response.status_code, 403, response.content)
        self.assertFalse(stored_query_models.QueryArchive.objects.exists())
        self.assertEqual(self.client.post(self.archive_url).status_code, 400)
        self.assertEqual(
            [query["id"] for query in self._list(
                recipient_client, "false", share_grants__recipient=self.recipient.id
            )["objects"]],
            [self.query.id],
        )
        self.assertEqual(self._list(recipient_client, "true")["objects"], [])
        self.assertEqual(
            recipient_client.get(f"/api/specify/spquery/{self.query.id}/").status_code, 200
        )
        self.assertEqual(stored_query_models.QueryArchive.objects.count(), 0)
        self.assertTrue(stored_query_models.QueryFavorite.objects.filter(
            owner=self.specifyuser, query=self.query
        ).exists())
        self.assertTrue(stored_query_models.QueryFavorite.objects.filter(
            owner=self.recipient, query=self.query
        ).exists())
        self.assertTrue(SpqueryShare.objects.filter(pk=grant.pk).exists())

    def test_restore_returns_a_personal_query_to_the_main_list(self):
        folder = stored_query_models.QueryFolder.objects.create(
            name="Former folder", owner=self.specifyuser
        )
        stored_query_models.QueryFolderMembership.objects.create(
            owner=self.specifyuser, query=self.query, folder=folder, section="personal"
        )
        self.assertEqual(self.client.post(self.archive_url).status_code, 200)
        version = self.query.version
        restore_url = f"/stored_query/query/{self.query.id}/restore/"
        response = self.client.post(restore_url)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(stored_query_models.QueryArchive.objects.filter(query=self.query).exists())
        self.assertFalse(stored_query_models.QueryFolderMembership.objects.filter(query=self.query).exists())
        self.assertFalse(stored_query_models.QueryFavorite.objects.filter(query=self.query).exists())
        self.assertEqual(
            [query["id"] for query in self._list(
                self.client, "false", query_folder_section="personal",
                share_grants__isnull="true",
            )["objects"]],
            [self.query.id],
        )
        self.query.refresh_from_db()
        self.assertEqual(self.query.version, version)
        self.assertEqual(self.client.post(restore_url).status_code, 400)

    def test_restore_requires_an_archived_personal_query_owned_by_the_user(self):
        self.assertEqual(self.client.post(self.archive_url).status_code, 200)
        grant = SpqueryShare.objects.create(collection=self.collection, query=self.query, recipient=self.recipient)
        restore_url = f"/stored_query/query/{self.query.id}/restore/"
        response = self._recipient_client().post(restore_url)
        self.assertEqual(response.status_code, 403, response.content)
        response = self.client.post(restore_url)
        self.assertEqual(response.status_code, 400, response.content)
        self.assertTrue(stored_query_models.QueryArchive.objects.filter(query=self.query).exists())
        self.assertTrue(SpqueryShare.objects.filter(pk=grant.pk).exists())

    def test_rejects_inaccessible_queries_and_invalid_archive_filters(self):
        response = self._recipient_client().post(self.archive_url)
        self.assertEqual(response.status_code, 404, response.content)
        self.assertFalse(stored_query_models.QueryArchive.objects.exists())
        for value in ("invalid", ""):
            response = self.client.get(self.collection_url, {"query_archive": value})
            self.assertEqual(response.status_code, 400, response.content)
