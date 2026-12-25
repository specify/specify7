from specifyweb.backend.permissions.permissions import (
    CollectionAccessPT,
    PermissionTarget,
    PermissionTargetAction,
    check_permission_targets,
    check_table_permissions,
)
from specifyweb.backend.stored_queries.permissions import QueryBuilderPt


class BulkDeletePT(PermissionTarget):
    resource = "/record/bulk_delete"
    delete = PermissionTargetAction()


def check_bulk_delete_permissions(collection, user, model, *, from_query: bool) -> None:
    """Check access both when the request is queued and when the worker runs."""
    targets = [CollectionAccessPT.access, BulkDeletePT.delete]
    if from_query:
        targets.append(QueryBuilderPt.execute)
    check_permission_targets(collection.id, user.id, targets)
    check_table_permissions(collection, user, model, "delete")
    if from_query:
        check_table_permissions(collection, user, model, "read")
