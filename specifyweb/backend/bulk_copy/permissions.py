from django.core.exceptions import PermissionDenied

from specifyweb.backend.permissions.exceptions import PermissionsException
from specifyweb.backend.permissions.permissions import (
    CollectionAccessPT,
    PermissionTarget,
    PermissionTargetAction,
    check_permission_targets,
    check_table_permissions,
)
from specifyweb.backend.stored_queries.permissions import QueryBuilderPt
from specifyweb.specify.models import Collection, Recordset, Recordsetitem


class BulkDeletePT(PermissionTarget):
    resource = "/record/bulk_delete"
    delete = PermissionTargetAction()


class BulkDeleteDenied(PermissionDenied, PermissionsException):
    status_code = 403


def check_bulk_delete_targets(collection, model, ids: list[int]) -> None:
    if model is Collection and collection.pk in ids:
        raise BulkDeleteDenied("You cannot delete the collection you are currently logged into.")


def check_bulk_delete_permissions(
    collection, user, model, *, from_query: bool, from_record_set: bool = False
) -> None:
    """Check access both when the request is queued and when the worker runs."""
    targets = [CollectionAccessPT.access, BulkDeletePT.delete]
    if from_query:
        targets.append(QueryBuilderPt.execute)
    check_permission_targets(collection.id, user.id, targets)
    # Bulk jobs bypass the single-record DELETE dispatcher.
    if model._meta.model_name in {"discipline", "uniquenessrule", "uniquenessrulefield"}:
        if not user.is_admin():
            raise BulkDeleteDenied("Specifyuser must be an institution admin")
    check_table_permissions(collection, user, model, "delete")
    if from_query or from_record_set:
        check_table_permissions(collection, user, model, "read")
    if from_record_set:
        # Match the editable Record Set form. The set itself is never deleted.
        for table in (Recordset, Recordsetitem):
            check_table_permissions(collection, user, table, "read")
            check_table_permissions(collection, user, table, "update")
