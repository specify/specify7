from typing import TypeVar

from django.apps import apps
from django.core.exceptions import PermissionDenied
from django.db.models import F, Model, Q, QuerySet
from django.http import Http404

from specifyweb.backend.permissions.exceptions import PermissionsException

QueryModel = TypeVar("QueryModel", bound=Model)


class QueryWriteDenied(PermissionDenied, PermissionsException):
    status_code = 403

    def to_json(self) -> dict:
        return {"QueryWriteDenied": str(self)}


def shared_query_ids():
    from specifyweb.backend.permissions.models import SpqueryShare
    from specifyweb.backend.stored_queries.models import QueryFolderMembership

    return (
        SpqueryShare.objects.values('query_id'),
        QueryFolderMembership.objects.filter(
            sharing_folder__sharing_group__isnull=False,
            owner_id=F('query__specifyuser_id'),
        ).values('query_id'),
    )


def query_is_shared(query_id: int) -> bool:
    grants, groups = shared_query_ids()
    query_model = apps.get_model("specify", "Spquery")
    return query_model.objects.filter(pk=query_id).filter(
        Q(pk__in=grants) | Q(pk__in=groups)
    ).exists()


def user_sharing_scopes(user_id: int) -> dict[str, set[int]]:
    """Return the division/discipline/collection ids the user belongs to.

    A user belongs to every collection they can access through Specify 7,
    and to the disciplines and divisions containing those collections.
    """
    from specifyweb.backend.context.collection_access import users_collections_for_sp7
    from specifyweb.specify.models import Discipline

    collections = users_collections_for_sp7(user_id)
    collection_ids = {collection.id for collection in collections}
    discipline_ids = {collection.discipline_id for collection in collections}
    division_ids = set(
        Discipline.objects.filter(pk__in=discipline_ids).values_list(
            'division_id', flat=True
        )
    )
    return {
        'collection': collection_ids,
        'discipline': discipline_ids,
        'division': division_ids,
    }


def filter_queries_for_user(
    queries: QuerySet[QueryModel], user_id: int, collection_id: int | None = None
) -> QuerySet[QueryModel]:
    from specifyweb.backend.permissions.models import UserPolicy
    from specifyweb.backend.stored_queries.models import QueryFolderMembership

    groups = ['everyone']
    if UserPolicy.objects.filter(
        specifyuser_id=user_id, collection=None, resource='%', action='%'
    ).exists():
        groups.append('admins')
    membership_filter = Q(sharing_folder__sharing_group__in=groups)
    scoped_groups = ('division', 'discipline', 'collection')
    if QueryFolderMembership.objects.filter(
        sharing_folder__sharing_group__in=scoped_groups,
        owner_id=F('query__specifyuser_id'),
    ).exists():
        scopes = user_sharing_scopes(user_id)
        if collection_id is not None:
            from specifyweb.specify.models import Collection
            active_scope = Collection.objects.filter(pk=collection_id).values_list(
                'discipline_id', 'discipline__division_id'
            ).first()
            if active_scope is None or collection_id not in scopes['collection']:
                scopes = {}
            else:
                discipline_id, division_id = active_scope
                scopes = {
                    'collection': {collection_id},
                    'discipline': {discipline_id},
                    'division': {division_id},
                }
        for group, scope_ids in scopes.items():
            if scope_ids:
                membership_filter |= Q(
                    sharing_folder__sharing_group=group,
                    sharing_folder__sharing_scope_id__in=scope_ids,
                )
    group_queries = QueryFolderMembership.objects.filter(
        membership_filter,
        owner_id=F('query__specifyuser_id'),
    ).values('query_id')
    direct_scope = Q(share_grants__collection__isnull=True)
    if collection_id is not None:
        direct_scope |= Q(share_grants__collection_id=collection_id)
    return queries.filter(
        Q(specifyuser_id=user_id) | (Q(share_grants__recipient_id=user_id) & direct_scope)
        | Q(pk__in=group_queries)
    ).distinct()


def ensure_query_access(query_id: int, user_id: int, collection_id: int | None = None) -> None:
    query_model = apps.get_model("specify", "Spquery")
    if not filter_queries_for_user(
        query_model.objects.filter(pk=query_id), user_id, collection_id
    ).exists():
        raise Http404("Query not found.")


def visible_query_ids(user_id: int, collection_id: int | None = None) -> tuple[list[int], list[int]]:
    query_model = apps.get_model("specify", "Spquery")
    field_model = apps.get_model("specify", "Spqueryfield")
    query_ids = list(
        filter_queries_for_user(query_model.objects.all(), user_id, collection_id).values_list(
            "pk", flat=True
        )
    )
    field_ids = list(
        field_model.objects.filter(query_id__in=query_ids).values_list(
            "pk", flat=True
        )
    )
    return query_ids, field_ids


def ensure_query_write_access(obj: Model, user_id: int) -> None:
    if isinstance(obj, apps.get_model("specify", "Spquery")):
        owner_id = getattr(obj, "specifyuser_id")
    elif (
        isinstance(obj, apps.get_model("specify", "Spqueryfield"))
        and getattr(obj, "query_id") is not None
    ):
        owner_id = getattr(obj, "query").specifyuser_id
    else:
        return

    if owner_id != user_id:
        raise QueryWriteDenied("Only the query owner can modify its definition.")
