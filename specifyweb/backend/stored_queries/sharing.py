import json

from django.db import connection, transaction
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

from .permissions import QueryBuilderPt


def eligible_recipient_ids(collection_id: int) -> set[int]:
    return users_with_collection_access([collection_id])


def users_with_collection_access(collection_ids: list[int]) -> set[int]:
    """Resolve membership for many users and collections in one query."""
    if not collection_ids:
        return set()
    placeholders = ', '.join(['%s'] * len(collection_ids))
    with connection.cursor() as cursor:
        cursor.execute(
            f"""
            SELECT DISTINCT specifyuser.specifyuserid
            FROM specifyuser
            JOIN collection ON collection.UserGroupScopeId IN ({placeholders})
            WHERE EXISTS (
                SELECT 1
                FROM spuserpolicy
                WHERE (spuserpolicy.collection_id = collection.UserGroupScopeId
                       OR spuserpolicy.collection_id IS NULL)
                  AND (spuserpolicy.specifyuser_id = specifyuser.specifyuserid
                       OR spuserpolicy.specifyuser_id IS NULL)
                  AND %s LIKE spuserpolicy.resource
                  AND %s LIKE spuserpolicy.action
            )
            OR EXISTS (
                SELECT 1
                FROM spuserrole
                JOIN sprole ON sprole.id = spuserrole.role_id
                JOIN sprolepolicy ON sprolepolicy.role_id = sprole.id
                WHERE spuserrole.specifyuser_id = specifyuser.specifyuserid
                  AND sprole.collection_id = collection.UserGroupScopeId
                  AND %s LIKE sprolepolicy.resource
                  AND %s LIKE sprolepolicy.action
            )
            """,
            [
                *collection_ids,
                CollectionAccessPT.resource,
                CollectionAccessPT.access.action(),
                CollectionAccessPT.resource,
                CollectionAccessPT.access.action(),
            ],
        )
        return {user_id for (user_id,) in cursor.fetchall()}


@require_http_methods(["GET", "PUT", "DELETE"])
@login_maybe_required
@never_cache
def manage_query_shares(request: HttpRequest, id: int) -> HttpResponse:
    from specifyweb.backend.permissions.models import SpqueryShare
    from specifyweb.backend.stored_queries.models import QueryArchive, QueryFolderMembership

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
        grants = query.share_grants.all()
        current_ids = set(grants.values_list("recipient_id", flat=True))
        can_share = query_pt(collection.id, user.id, QueryBuilderPt.share).allowed and (
            query_pt(collection.id, user.id, CollectionAccessPT.access).allowed
        )

        if request.method == "GET":
            recipient_ids = sorted(current_ids)
            response = {
                "recipientIds": recipient_ids,
                "version": query.version,
                "canAddRecipients": can_share,
            }
            if QueryFolderMembership.objects.filter(
                query=query, owner=user, sharing_folder__sharing_group__isnull=False,
            ).exists():
                response["folderSharing"] = True
            if can_share or current_ids:
                users = Specifyuser.objects.all()
                if not can_share:
                    users = users.filter(pk__in=current_ids)
                elif user.pk not in current_ids:
                    users = users.exclude(pk=user.pk)
                response["users"] = list(users.order_by("name", "id").values("id", "name"))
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
            existing_count = Specifyuser.objects.filter(pk__in=added_ids).exclude(pk=user.pk).count()
            if existing_count != len(added_ids):
                return HttpResponseBadRequest(
                    "Select existing users other than the query owner."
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
                SpqueryShare(query=query, recipient_id=recipient_id)
                for recipient_id in sorted(added_ids)
            ]
        )

        return JsonResponse({"recipientIds": recipient_ids, "version": query.version})
