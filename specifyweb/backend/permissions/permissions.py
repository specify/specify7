from typing import (
    Any,
    Literal,
    NamedTuple,
)
from collections.abc import Callable, Iterable
from contextvars import ContextVar
from contextlib import contextmanager

import logging

logger = logging.getLogger(__name__)

from django.db import connection
from django.db.models import Model

from specifyweb.specify.models import Agent
from specifyweb.specify.datamodel import Table
from specifyweb.backend.cache.thread import ThreadCache

from . import models

registry: dict[str, list[str]] = dict()


class PermissionTargetAction:
    _resource = "undefined"
    _action = "undefined"

    def resource(self) -> str:
        return self._resource

    def action(self) -> str:
        return self._action


class PermissionTargetMeta(type):
    def __new__(cls, name, bases, attrs):
        if bases:  # skip PermissionsTarget base class
            resource: str = attrs["resource"]
            if resource in registry:
                raise AssertionError(
                    f"Resource '{resource}' already in Permissions registry",
                    {
                        "resource": resource,
                        "localizationKey": "resourceInPermissionRegistry",
                    },
                )

            actions = registry[resource] = []

            for k, v in attrs.items():
                if isinstance(v, PermissionTargetAction):
                    v._resource = attrs["resource"]
                    v._action = k
                    actions.append(k)

        return super().__new__(cls, name, bases, attrs)


class PermissionTarget(metaclass=PermissionTargetMeta):
    pass


class PermRequest(NamedTuple):
    collectionid: int | None
    userid: int
    resource: str
    action: str


def check_permission_targets(
    collectionid: int | None, userid: int, targets: list[PermissionTargetAction]
) -> None:
    if not targets:
        return

    perm_requests = [
        PermRequest(collectionid, userid, t.resource(), t.action()) for t in targets
    ]
    results = [(r, *query(*r)) for r in perm_requests]
    logger.debug("permissions check: %s", results)

    denials = [r for r, allowed, _, _ in results if not allowed]
    if denials:
        raise NoMatchingRuleException(denials)


def has_target_permission(
    collectionid: int | None, userid: int, targets: list[PermissionTargetAction]
):
    try:
        check_permission_targets(collectionid, userid, targets)
        return True
    except NoMatchingRuleException:
        return False


class PermissionsException(Exception):
    status_code = 500

    def to_json(self) -> dict:
        return {"PermissionsException": repr(self)}


class NoMatchingRuleException(PermissionsException):
    status_code = 403

    def __init__(self, denials: list[PermRequest]):
        self.denials = denials

    def to_json(self) -> dict:
        return {"NoMatchingRuleException": [d._asdict() for d in self.denials]}


class NoAdminUsersException(PermissionsException):
    status_code = 400

    def to_json(self) -> dict:
        return {"NoAdminUsersException": {}}


def enforce(
    collection: int | Model | None, actor, resources: list[str], action: str
) -> None:
    if not resources:
        return

    if isinstance(actor, Agent):
        userid = actor.specifyuser_id
    else:
        if not isinstance(actor, models.Specifyuser):
            raise AssertionError(
                f"Agent '{actor}' is not a SpecifyUser",
                {"actor": actor, "localizationKey": "actorIsNotSpecifyUser"},
            )
        userid = actor.id

    if userid is None:
        raise PermissionsException(f"agent {actor} is not a Specify user")

    if isinstance(collection, int) or collection is None:
        collectionid = collection
    else:
        if not isinstance(collection, models.Collection):
            raise AssertionError(
                f"Unexpted type of collection '{collection.__class__.__name__}'. Expected '{models.Collection.__class__.__name__}'",
                {
                    "unexptectedTypeName": collection.__class__.__name__,
                    "collectionName": models.Collection.__class__.__name__,
                    "localizationKey": "unexpectedCollectionType",
                },
            )
        collectionid = collection.id

    perm_requests = [
        PermRequest(collectionid, userid, resource, action) for resource in resources
    ]
    results = [(r, *query(*r)) for r in perm_requests]
    logger.debug("permissions check: %s", results)

    denials = [r for r, allowed, _, _ in results if not allowed]
    if denials:
        raise NoMatchingRuleException(denials)


class QueryResult(NamedTuple):
    allowed: bool
    matching_user_policies: list
    matching_role_policies: list

_permission_query_cache = ThreadCache[PermRequest, QueryResult](
    ContextVar(
        "permission_query_cache",
        default=None,
    )
)

def query_pt(
    collectionid: int | None, userid: int, target: PermissionTargetAction
) -> QueryResult:
    return query(collectionid, userid, target.resource(), target.action())


def _get_spuser_policies(collectionid: int | None, userid: int, resource: str, action: str):
    with connection.cursor() as cursor:
        cursor.execute(
            """
        select collection_id, specifyuser_id, resource, action
        from spuserpolicy
        where (collection_id = %(collectionid)s or collection_id is null)
        and (specifyuser_id = %(userid)s or specifyuser_id is null)
        and %(resource)s like resource
        and %(action)s like action
        """,
            {
                "collectionid": collectionid,
                "userid": userid,
                "resource": resource,
                "action": action,
            },
        )

        ups = [
            dict(zip(("collectionid", "userid", "resource", "action"), r))
            for r in cursor.fetchall()
        ]
    return ups

def _get_role_policies(collectionid: int | None, userid: int, resource: str, action: str):
    with connection.cursor() as cursor:
        cursor.execute(
            """
        select r.id, r.name, resource, action
        from spuserrole ur
        join sprole r on r.id = ur.role_id
        join sprolepolicy rp on rp.role_id = r.id
        where ur.specifyuser_id = %(userid)s
        and collection_id = %(collectionid)s
        and %(resource)s like resource
        and %(action)s like action
        """,
            {
                "collectionid": collectionid,
                "userid": userid,
                "resource": resource,
                "action": action,
            },
        )

        rps = [
            dict(zip(("roleid", "rolename", "resource", "action"), r))
            for r in cursor.fetchall()
        ]
    return rps

def query(
    collectionid: int | None, userid: int, resource: str, action: str
) -> QueryResult:
    def get_query_result():
        user_policies = _get_spuser_policies(
            collectionid=collectionid,
            userid=userid,
            resource=resource,
            action=action
        )

        role_policies = _get_role_policies(
            collectionid=collectionid,
            userid=userid,
            resource=resource,
            action=action
        )

        return QueryResult(
            allowed=(bool(user_policies) or bool(role_policies)),
            matching_user_policies=user_policies,
            matching_role_policies=role_policies
        )
    request = PermRequest(collectionid, userid, resource, action)
    return _permission_query_cache.get_or_set(request, get_query_result)

@contextmanager
def cache_permission_queries():
    with (
        _permission_query_cache.activate()
    ):
        yield

TABLE_ACTION = Literal["read", "create", "update", "delete"]

def check_table_permissions(collection, actor, obj, action: TABLE_ACTION) -> None:
    if isinstance(obj, Table):
        name = obj.name.lower()
    else:
        name = obj.specify_model.name.lower()
    enforce(collection, actor, [f"/table/{name}"], action)

def has_table_permission(collection_id, user_id, table_name: str, action: TABLE_ACTION) -> bool:
    return query(collection_id, user_id, f'/table/{table_name.lower()}', action).allowed

def check_field_permissions(collection, actor, obj, fields: Iterable[str], action: str) -> None:
    if isinstance(obj, Table):
        table = obj.name.lower()
    else:
        table = obj.specify_model.name.lower()
    enforce(collection, actor, [f"/field/{table}/{field}" for field in fields], action)

def shared_numbering_checker(user, model, field_name: str) -> Callable[[str, set[int]], None]:
    def check_shared(scope: str, ids: set[int]) -> None:
        if user is None:
            raise NoMatchingRuleException([])
        # Authorize the same membership snapshot used to calculate the maximum.
        lookup = {'coll': 'pk', 'dsp': 'discipline_id', 'div': 'discipline__division_id'}[scope]
        sources = models.Collection.objects.filter(**{lookup + '__in': ids}).values_list('pk', lookup)
        if {scope_id for _, scope_id in sources} != ids:
            raise NoMatchingRuleException([])
        try:
            for source_id, _ in sources:
                check_permission_targets(source_id, user.id, [CollectionAccessPT.access])
                check_table_permissions(source_id, user, model, 'read')
                check_field_permissions(source_id, user, model, [field_name], 'read')
        except NoMatchingRuleException:
            # Do not disclose which other collections contribute to the scheme.
            raise NoMatchingRuleException([]) from None

    return check_shared


def table_permissions_checker(collection, actor, action: TABLE_ACTION) -> Callable[[Any], None]:
    def checker(obj) -> None:
        check_table_permissions(collection, actor, obj, action)

    return checker


def skip_collection_access_check(view):
    view.__skip_sp_collection_access_check = True
    return view


class CollectionAccessPT(PermissionTarget):
    resource = "/system/sp7/collection"
    access = PermissionTargetAction()
