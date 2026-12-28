import hashlib
import json
import logging

from django.db import transaction
from django.http import Http404
from sqlalchemy import func

from specifyweb.celery_tasks import LogErrorsTask, app
from specifyweb.backend.bulk_copy.permissions import check_bulk_delete_permissions
from specifyweb.backend.businessrules.rules.attachment_rules import defer_attachment_file_deletion
from specifyweb.backend.notifications.models import Message
from specifyweb.backend.stored_queries import models
from specifyweb.backend.stored_queries.execution import BuildQueryProps, build_query
from specifyweb.backend.stored_queries.queryfield import fields_from_json
from specifyweb.backend.stored_queries.selection import parse_selection
from specifyweb.backend.trees.utils import get_treedef_scope_filters
from specifyweb.specify import models as spmodels
from specifyweb.specify.api.crud import delete_resource, get_model_or_404, get_object_or_404
from specifyweb.specify.api.filter_by_col import filter_by_collection

logger = logging.getLogger(__name__)


@app.task(base=LogErrorsTask, bind=True)
def bulk_delete_task(
    self,
    collection_id: int,
    user_id: int,
    agent_id: int,
    table_name: str,
    ids: list[int],
    spquery: dict | None = None,
    target_digest: str | None = None,
    record_set_id: int | None = None,
) -> None:
    """Run bulk deletion as a background Celery task within a single transaction.

    Resolve the checked query or Record Set in the same transaction as
    deletion so a failure rolls back the entire batch.
    """
    collection = spmodels.Collection.objects.get(id=collection_id)

    def progress(current: int, total: int) -> None:
        if not self.request.called_directly:
            self.update_state(
                state='PROGRESS',
                meta={'current': current, 'total': total},
            )

    # 1) Notify the user that the task has started
    Message.objects.create(
        user_id=user_id,
        content=json.dumps({
            'type': 'bulk-delete-started',
            'table': table_name,
            'count': len(ids) or ('entire record set' if record_set_id is not None else 'entire query'),
            'taskid': self.request.id,
        }),
    )

    try:
        # A queued job must still belong to the requesting user in this collection.
        agent = (
            filter_by_collection(spmodels.Agent.objects, collection)
            .select_related('specifyuser')
            .get(id=agent_id, specifyuser_id=user_id)
        )
        total = do_bulk_delete(
            collection, agent, table_name, ids, spquery, progress, target_digest, record_set_id
        )

    except Exception:
        # 2a) Task failed – notify the user and re-raise
        Message.objects.create(
            user_id=user_id,
            content=json.dumps({
                'type': 'bulk-delete-failed',
                'table': table_name,
                'taskid': self.request.id,
            }),
        )
        raise

    # 2b) Task succeeded
    if not self.request.called_directly:
        self.update_state(
            state='SUCCESS',
            meta={'current': total, 'total': total},
        )

    Message.objects.create(
        user_id=user_id,
        content=json.dumps({
            'type': 'bulk-delete-succeeded',
            'table': table_name,
            'taskid': self.request.id,
            'count': total,
        }),
    )


def query_target_digest(
    collection, model, ids: list[int], record_set_id: int | None = None
) -> str:
    """Compare the checked records with the worker's matches regardless of order."""
    target = [collection.id, model.specify_model.tableId, sorted(ids)]
    if record_set_id is not None:
        target.append(record_set_id)
    return hashlib.sha256(json.dumps(target).encode()).hexdigest()


def _record_set_ids(collection, user, model, record_set_id: int, *, lock=False) -> list[int]:
    """Resolve every member of a saved personal set, including unloaded pages."""
    sets = spmodels.Recordset.objects
    record_set = get_object_or_404(
        sets.select_for_update() if lock else sets,
        pk=record_set_id,
        collectionmemberid=collection.id,
        specifyuser=user,
        dbtableid=model.specify_model.tableId,
        type=0,
    )
    items = record_set.recordsetitems.all()
    if lock:
        items = items.select_for_update()
    # Multiple membership rows may refer to the same record.
    ids = list(items.values_list('recordid', flat=True).distinct())
    if model is spmodels.Recordset and record_set_id in ids:
        raise Http404
    return ids


def _query_record_ids(collection, user, model, spquery: dict) -> tuple[list[int], int]:
    """Return distinct deletion targets and the number of matching query rows."""
    table_id = spquery['contexttableid']
    if model.specify_model.tableId != table_id:
        raise ValueError('Query table does not match bulk delete table.')
    if spquery.get('collectionid') not in (None, collection.id):
        raise ValueError('Query collection does not match bulk delete collection.')
    if any(spquery.get(key) for key in ('countonly', 'selectdistinct', 'smushed')):
        raise ValueError('Bulk delete requires individual query records.')

    fields = fields_from_json(spquery['fields'])
    if not fields or any(
        field.fieldspec.root_table.tableId != table_id for field in fields
    ):
        raise ValueError('Bulk delete requires query fields for the target table.')

    props = BuildQueryProps(
        recordsetid=spquery.get('recordsetid'),
        search_synonymy=bool(spquery.get('searchsynonymy')),
        formatauditobjs=bool(spquery.get('formatauditrecids')),
        selection=parse_selection(spquery.get('selection')),
    )
    with models.session_context() as session:
        query, _ = build_query(session, collection, user, table_id, fields, props)
        # The query mapper adds this alias when it builds the table class.
        id_field = getattr(models.models_by_tableid[table_id], '_id')
        if props.search_synonymy:
            # Synonym expansion rebuilds the outer WHERE clause. A taxon may
            # also identify objects outside the collection or source Record Set.
            scope, _ = build_query(
                session,
                collection,
                user,
                table_id,
                [],
                BuildQueryProps(recordsetid=props.recordsetid),
            )
            query = query.filter(id_field.in_(scope))
        # One-to-many joins may display several rows for the same record.
        ids = []
        row_count = 0
        matches = query.with_entities(id_field, func.count()).group_by(id_field)
        for record_id, count in matches:
            ids.append(record_id)
            row_count += count
        return ids, row_count


def _deletion_targets(collection, model):
    if model is spmodels.Taxon:
        # Query Builder also includes trees linked by a Collection Object Type.
        trees = spmodels.Taxontreedef.objects.filter(
            get_treedef_scope_filters(collection, 'taxon')
        )
        return model.objects.filter(definition__in=trees)
    return filter_by_collection(model.objects.all(), collection, strict=False)


@transaction.atomic
@defer_attachment_file_deletion()
def do_bulk_delete(
    collection,
    agent,
    table_name: str,
    ids: list[int],
    spquery: dict | None = None,
    progress=None,
    target_digest: str | None = None,
    record_set_id: int | None = None,
) -> int:
    """Delete the batch atomically and return the number of records deleted."""

    model = get_model_or_404(table_name)
    check_bulk_delete_permissions(
        collection, agent.specifyuser, model,
        from_query=not ids and record_set_id is None,
        from_record_set=record_set_id is not None,
    )

    if record_set_id is not None:
        if ids or spquery is not None or not target_digest:
            raise ValueError('Expected a checked Record Set.')
        ids = _record_set_ids(collection, agent.specifyuser, model, record_set_id, lock=True)
        if query_target_digest(collection, model, ids, record_set_id) != target_digest:
            raise ValueError('Record Set members changed after the deletion check.')
    elif ids == [] and spquery is not None:
        ids, _ = _query_record_ids(collection, agent.specifyuser, model, spquery)
        if (
            target_digest is not None
            and query_target_digest(collection, model, ids) != target_digest
        ):
            raise ValueError('Query matches changed after the deletion check.')

    if not ids:
        raise ValueError('No record IDs to delete.')

    # An explicit selection skips query execution. Scope each lookup as well
    # so an ID from another collection aborts the transaction.
    targets = _deletion_targets(collection, model)
    total = len(ids)
    for current, record_id in enumerate(ids, start=1):
        # delete_resource raises an exception on failure, causing
        # the entire transaction to roll back.
        delete_resource(collection, agent, targets, record_id, None)
        if progress is not None:
            progress(current, total)
    return total
