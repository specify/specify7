import json

from django.db import connection, transaction
from django.db.models import Q
from django.http import (
    HttpRequest,
    HttpResponse,
    HttpResponseBadRequest,
    HttpResponseForbidden,
    JsonResponse,
)
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from specifyweb.backend.permissions.permissions import CollectionAccessPT, query_pt
from specifyweb.specify.api.crud import bump_version
from specifyweb.specify.api.exceptions import MissingVersionException, StaleObjectException
from specifyweb.specify.models import Spquery, Specifyuser
from specifyweb.specify.views import HttpResponseConflict, login_maybe_required


def eligible_recipient_ids(collection_id: int) -> set[int]:
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT specifyuser.specifyuserid
            FROM specifyuser
            WHERE EXISTS (
                SELECT 1
                FROM spuserpolicy
                WHERE (spuserpolicy.collection_id = %(collection_id)s
                       OR spuserpolicy.collection_id IS NULL)
                  AND (spuserpolicy.specifyuser_id = specifyuser.specifyuserid
                       OR spuserpolicy.specifyuser_id IS NULL)
                  AND %(resource)s LIKE spuserpolicy.resource
                  AND %(action)s LIKE spuserpolicy.action
            )
            OR EXISTS (
                SELECT 1
                FROM spuserrole
                JOIN sprole ON sprole.id = spuserrole.role_id
                JOIN sprolepolicy ON sprolepolicy.role_id = sprole.id
                WHERE spuserrole.specifyuser_id = specifyuser.specifyuserid
                  AND sprole.collection_id = %(collection_id)s
                  AND %(resource)s LIKE sprolepolicy.resource
                  AND %(action)s LIKE sprolepolicy.action
            )
            """,
            {
                "collection_id": collection_id,
                "resource": CollectionAccessPT.resource,
                "action": CollectionAccessPT.access.action(),
            },
        )
        return {user_id for (user_id,) in cursor.fetchall()}


def get_query_share_recipients(recipient_ids: set[int]) -> dict:
    users = Specifyuser.objects.filter(id__in=recipient_ids).order_by("name", "id")
    return {
        "collections": [{"users": list(users.values("id", "name"))}],
        "usersWithoutCollection": [],
    }


@require_http_methods(["GET", "PUT", "DELETE"])
@login_maybe_required
@never_cache
def manage_query_shares(request: HttpRequest, id: int) -> HttpResponse:
    from specifyweb.backend.permissions.models import SpqueryShare
    from specifyweb.backend.stored_queries.models import QueryArchive, QueryFolderMembership
    from specifyweb.backend.stored_queries.views import QueryBuilderPt

    with transaction.atomic():
        if request.method != "GET":
            Specifyuser.objects.select_for_update().get(pk=request.specify_user.id)
        query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
        user = request.specify_user
        if query.specifyuser_id != user.id:
            return HttpResponseForbidden(
                "Only the query owner can manage query sharing."
            )

        collection = request.specify_collection
        grants = query.share_grants.filter(
            Q(collection_id=collection.id) | Q(collection__isnull=True)
        )
        current_ids = set(grants.values_list("recipient_id", flat=True))
        can_share = query_pt(collection.id, user.id, QueryBuilderPt.share).allowed and (
            query_pt(collection.id, user.id, CollectionAccessPT.access).allowed
        )

        if request.method == "GET":
            recipient_ids = sorted(current_ids)
            response = {
                "recipientIds": recipient_ids,
                "version": query.version,
                "collectionName": collection.collectionname or "",
                "legacyRecipientIds": list(
                    grants.filter(collection__isnull=True)
                    .order_by("recipient_id").values_list("recipient_id", flat=True)
                ),
                "canAddRecipients": can_share,
            }
            if QueryFolderMembership.objects.filter(
                query=query, owner=user, sharing_folder__sharing_group__isnull=False,
            ).exists():
                response["folderSharing"] = True
            if can_share or current_ids:
                available_ids = current_ids
                if can_share:
                    available_ids = current_ids | eligible_recipient_ids(collection.id)
                response.update(get_query_share_recipients(available_ids))
            return JsonResponse(response)

        if QueryFolderMembership.objects.filter(
            query=query, owner=user, sharing_folder__sharing_group__isnull=False,
        ).exists():
            return HttpResponseConflict(
                "Remove folder sharing before changing individual query sharing."
            )

        if request.method == "DELETE":
            bump_version(query, query.version)
            grants.delete()
            return JsonResponse({"recipientIds": [], "version": query.version})

        try:
            data = json.loads(request.body)
        except ValueError:
            return HttpResponseBadRequest("Request body must contain valid JSON.")

        recipient_ids = data.get("recipientIds") if isinstance(data, dict) else None
        if (
            not isinstance(recipient_ids, list)
            or any(
                type(recipient_id) is not int or recipient_id < 1
                for recipient_id in recipient_ids
            )
            or len(set(recipient_ids)) != len(recipient_ids)
        ):
            return HttpResponseBadRequest(
                "recipientIds must be a list of unique positive user IDs."
            )

        if recipient_ids and QueryArchive.objects.filter(owner=user, query=query).exists():
            return HttpResponseBadRequest("Restore this query before sharing it.")

        added_ids = set(recipient_ids) - current_ids
        if added_ids:
            if not can_share:
                return HttpResponseForbidden("You cannot share queries in this collection.")
            if not added_ids <= eligible_recipient_ids(collection.id):
                return HttpResponseBadRequest(
                    "New recipients must have access to this collection."
                )

        # Use the query's optimistic locking version while holding its row lock.
        # A stale save must leave the current grants untouched.
        try:
            bump_version(query, data.get("version"))
        except MissingVersionException:
            return HttpResponseBadRequest(
                "A required version value is missing or invalid."
            )
        except StaleObjectException:
            return HttpResponseConflict(
                "The query was modified by another request. Please reload and try again."
            )

        grants.exclude(recipient_id__in=recipient_ids).delete()
        SpqueryShare.objects.bulk_create(
            [
                SpqueryShare(query=query, recipient_id=recipient_id, collection_id=collection.id)
                for recipient_id in sorted(added_ids)
            ]
        )

        return JsonResponse({"recipientIds": recipient_ids, "version": query.version})
