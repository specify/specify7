import json
import logging
from collections import defaultdict
from graphlib import CycleError, TopologicalSorter
from itertools import batched

from django.core.exceptions import BadRequest
from django.core.signing import Signer
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.http import Http404
from sqlalchemy import func

from specifyweb.celery_tasks import LogErrorsTask, app
from specifyweb.backend.bulk_copy.permissions import (
    BulkDeleteDenied,
    check_bulk_delete_permissions,
)
from specifyweb.backend.businessrules.rules.attachment_rules import defer_attachment_file_deletion
from specifyweb.backend.delete_blockers.views import collect_delete_impact
from specifyweb.backend.notifications.models import Message
from specifyweb.backend.stored_queries import models
from specifyweb.backend.stored_queries.access import ensure_query_write_access
from specifyweb.backend.stored_queries.execution import BuildQueryProps, QuerySort, build_query, record_id_digest
from specifyweb.backend.stored_queries.query_ops import QueryOps
from specifyweb.backend.stored_queries.queryfield import QueryField, fields_from_json
from specifyweb.backend.stored_queries.selection import parse_selection
from specifyweb.backend.trees.utils import get_treedef_scope_filters
from specifyweb.specify import models as spmodels
from specifyweb.specify.api.crud import (
    delete_resource,
    get_discipline_delete_guard_blockers,
    get_model,
    get_object_or_404,
    is_discipline,
    prepare_discipline_for_delete,
)
from specifyweb.specify.api.filter_by_col import filter_by_collection
from specifyweb.specify.datamodel import is_tree_table
from specifyweb.specify.models_utils.load_datamodel import DoesNotExistError, Relationship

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
    related_digest: str | None = None,
) -> None:
    """Run bulk deletion as a background Celery task within a single transaction.

    Resolve the checked query or Record Set in the same transaction as
    deletion so a failure rolls back the entire batch.
    """
    def progress(current: int, total: int) -> None:
        if not self.request.called_directly:
            self.update_state(
                state='PROGRESS',
                meta={'current': current, 'total': total},
            )

    try:
        collection = spmodels.Collection.objects.filter(pk=collection_id).first()
        if collection is None:
            raise ValueError(f'Collection {collection_id} not found.')

        # A queued job must still belong to the requesting user in this collection.
        agent = (
            filter_by_collection(spmodels.Agent.objects, collection)
            .select_related('specifyuser')
            .filter(pk=agent_id, specifyuser_id=user_id)
            .first()
        )
        if agent is None:
            raise ValueError(f'Agent {agent_id} unavailable for this user and collection.')

        Message.objects.create(
            user_id=user_id,
            content=json.dumps({
                'type': 'bulk-delete-started',
                'table': table_name,
                'taskid': self.request.id,
            }),
        )
        total = do_bulk_delete(
            collection, agent, table_name, ids, spquery, progress, target_digest, record_set_id, related_digest
        )

    except Exception:
        Message.objects.create(
            user_id=user_id,
            content=json.dumps({
                'type': 'bulk-delete-failed',
                'table': table_name,
                'taskid': self.request.id,
            }),
        )
        raise

    if not self.request.called_directly:
        try:
            self.update_state(
                state='SUCCESS',
                meta={'current': total, 'total': total},
            )
        except Exception:
            # Deletion has committed. Keep the notification independent of the status backend.
            logger.exception("Could not record success for bulk delete task %s", self.request.id)

    Message.objects.create(
        user_id=user_id,
        content=json.dumps({
            'type': 'bulk-delete-succeeded',
            'table': table_name,
            'taskid': self.request.id,
            'count': total,
        }),
    )


def _valid_delete_target(ids, query, record_set_id) -> bool:
    """Accept one target and never coerce request values to record IDs."""
    if not isinstance(ids, list):
        return False
    if record_set_id is not None:
        return type(record_set_id) is int and record_set_id > 0 and not ids and query is None
    if not ids:
        return isinstance(query, dict)
    return (
        query is None
        and all(type(pk) is int and pk > 0 for pk in ids)
        and len(set(ids)) == len(ids)
    )


def query_target_digest(
    collection, model, ids: list[int], record_set_id: int | None = None
) -> str:
    return record_id_digest(collection.id, model.specify_model.tableId, ids, record_set_id)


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


def _validate_query_flags(data: dict, *keys: str) -> None:
    # A string such as "false" would otherwise enable a filter option.
    for key in keys:
        value = data.get(key)
        if value is not None and not isinstance(value, bool):
            raise ValueError(f'Invalid query flag: {key}.')


def _parse_delete_query(
    collection, model, spquery: dict
) -> tuple[list[QueryField], BuildQueryProps]:
    """Validate the query before dispatch and again before executing it."""
    table_id = spquery.get('contexttableid')
    if type(table_id) is not int or model.specify_model.tableId != table_id:
        raise ValueError('Query table does not match bulk delete table.')
    collection_id = spquery.get('collectionid')
    if collection_id is not None and (
        type(collection_id) is not int or collection_id != collection.id
    ):
        raise ValueError('Query collection does not match bulk delete collection.')
    if any(spquery.get(key) for key in ('countonly', 'selectdistinct', 'smushed')):
        raise ValueError('Bulk delete requires individual query records.')
    _validate_query_flags(spquery, 'searchsynonymy', 'formatauditrecids')

    raw_fields = spquery.get('fields')
    if not isinstance(raw_fields, list) or not raw_fields:
        raise ValueError('Bulk delete requires query fields for the target table.')
    for raw in raw_fields:
        if not isinstance(raw, dict):
            raise ValueError('Invalid query field.')
        _validate_query_flags(raw, 'isrelfld', 'isnot', 'isstrict')
        value = raw.get('startvalue')
        if not isinstance(value, str):
            raise ValueError('Invalid query filter value.')
        # The query parser discards values on formatted relationships.
        if raw.get('isrelfld') and value:
            raise ValueError('Cannot filter a formatted relationship by value.')

    try:
        # Pair each parsed field with its string ID in fields_from_json order.
        raw_fields = sorted(raw_fields, key=lambda raw: raw['position'])
        fields = fields_from_json(raw_fields)
        selection = parse_selection(spquery.get('selection'))
    except (KeyError, TypeError, AttributeError, AssertionError, DoesNotExistError, BadRequest) as exc:
        raise ValueError('Invalid bulk delete query.') from exc

    for raw, field in zip(raw_fields, fields):
        if field.fieldspec.root_table.tableId != table_id:
            raise ValueError('Bulk delete requires query fields for the target table.')
        if any(step is None for step in field.fieldspec.join_path):
            raise ValueError('Unknown query relationship.')
        # The parser can return the previous join for an unknown field.
        # Formatted relationships can end in the relationship name, the
        # related table name (legacy queries) or an empty string.
        terminal = raw['stringid'].split('.', 2)[-1].lower()
        resolved = field.fieldspec.get_field()
        if terminal and (
            resolved is None
            or isinstance(resolved, Relationship)
            and terminal not in (resolved.name.lower(), resolved.relatedModelName.lower())
        ):
            raise ValueError('Unknown query field.')
        if type(field.op_num) is not int or not 0 <= field.op_num < len(QueryOps.OPERATIONS):
            raise ValueError('Invalid query operation.')
        if type(field.sort_type) is not int or not 0 <= field.sort_type < len(QuerySort.SORT_TYPES):
            raise ValueError('Invalid query sort order.')
        # Formatted rows can have no field, but a filter on a missing field
        # would be silently ignored and could widen the deletion.
        if resolved is None and (
            field.op_num != 8 or field.negate or field.value
        ):
            raise ValueError('Unknown query filter field.')

    record_set_id = spquery.get('recordsetid')
    if record_set_id is not None and (type(record_set_id) is not int or record_set_id <= 0):
        raise ValueError('Invalid query Record Set.')
    return fields, BuildQueryProps(
        recordsetid=record_set_id,
        search_synonymy=bool(spquery.get('searchsynonymy')),
        formatauditobjs=bool(spquery.get('formatauditrecids')),
        selection=selection,
    )


def _query_record_ids(collection, user, model, spquery: dict) -> tuple[list[int], int]:
    """Return distinct deletion targets and the number of matching query rows."""
    fields, props = _parse_delete_query(collection, model, spquery)
    table_id = model.specify_model.tableId
    with models.session_context() as session:
        query, _ = build_query(session, collection, user, table_id, fields, props)
        # The query mapper adds this alias when it builds the table class.
        id_field = getattr(models.models_by_tableid[table_id], '_id')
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


def _container_delete_order(collection, ids: list[int], *, lock: bool) -> list[int]:
    """Check the entire cascade and return only selected containers, child first."""
    targets = _deletion_targets(collection, spmodels.Container)
    containers = spmodels.Container.objects.all()
    if lock:
        targets = targets.select_for_update()
        containers = containers.select_for_update()

    selected = set(ids)
    seen = set(targets.filter(pk__in=ids).values_list('pk', flat=True))
    if seen != selected:
        raise Http404

    # Only descendants can be deleted. An unselected parent may belong to
    # another collection, but a child outside this collection must stop the job.
    order = TopologicalSorter[int]()
    for pk in ids:
        order.add(pk)
    pending = selected
    while pending:
        children = containers.filter(parent_id__in=pending).values_list(
            'pk', 'parent_id', 'collectionmemberid'
        )
        pending = set()
        for child, parent, collection_id in children:
            if collection_id != collection.pk:
                raise BulkDeleteDenied("Cannot delete containers across collections.")
            assert parent is not None  # parent_id__in excludes root containers.
            order.add(parent, child)
            if child not in seen:
                seen.add(child)
                pending.add(child)
    try:
        return [pk for pk in order.static_order() if pk in selected]
    except CycleError as exc:
        raise BulkDeleteDenied("Cannot delete containers with circular parent links.") from exc


def _checked_delete_ids(collection, model, ids: list[int], *, lock: bool = False) -> list[int]:
    """Apply the same target checks during preview, submission and execution."""
    if model is spmodels.Collection and collection.pk in ids:
        raise BulkDeleteDenied("You cannot delete the collection you are currently logged into.")
    if model is spmodels.Container:
        return _container_delete_order(collection, ids, lock=lock)
    return ids


def bulk_delete_impact(
    collection, user, target, ids: list[int], *, lock: bool = False
) -> tuple[set[str], dict[str, set[int]]]:
    """Use the same related records for the preview and the worker's final check."""
    targets = _deletion_targets(collection, target)
    if lock:
        targets = targets.select_for_update()
    if target is spmodels.Spqueryfield:
        targets = targets.select_related('query')
    blocked_by: set[str] = set()
    related_ids: dict[str, set[int]] = defaultdict(set)
    # Follow protected relationships once per batch instead of once per row.
    for batch in batched(ids, 500):
        objects = list(targets.filter(pk__in=batch))
        if len(objects) != len(batch):
            raise Http404
        # The collector does not run the Agent pre_delete rule.
        if target is spmodels.Agent and any(obj.specifyuser_id is not None for obj in objects):
            blocked_by.add(spmodels.Specifyuser.__name__)
        if target in (spmodels.Spquery, spmodels.Spqueryfield):
            for obj in objects:
                ensure_query_write_access(obj, user.id)
        if is_discipline(target):
            for obj in objects:
                guards = get_discipline_delete_guard_blockers(obj)
                if guards:
                    blocked_by.update(blocker['table'] for blocker in guards)
                    continue
                # Match single-record deletion without keeping any setup or tree changes.
                with transaction.atomic(using=targets.db):
                    prepare_discipline_for_delete(obj, related_ids=related_ids)
                    blocked_by.update(
                        collect_delete_impact(
                            [obj], targets.db, collection, user, related_ids, known_blockers=blocked_by, lock=lock
                        )
                    )
                    transaction.set_rollback(True, using=targets.db)
            continue
        blocked_by.update(
            collect_delete_impact(
                objects, targets.db, collection, user, related_ids, known_blockers=blocked_by, lock=lock
            )
        )

    # A tree descendant can also be one of the selected records.
    related_ids[target.specify_model.name].difference_update(ids)
    return blocked_by, {name: pks for name, pks in related_ids.items() if pks}


def related_record_digest(related_ids: dict[str, set[int]]) -> str | None:
    # Missing means the preview had no related records. Include hidden tables
    # without exposing their IDs or letting clients guess them from a plain hash.
    if not related_ids:
        return None
    records = {name: sorted(pks) for name, pks in related_ids.items()}
    return Signer(salt='bulk-delete-related').signature(json.dumps(records, sort_keys=True))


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
    related_digest: str | None = None,
) -> int:
    """Delete the batch atomically and return the number of records deleted."""

    if not _valid_delete_target(ids, spquery, record_set_id):
        raise ValueError('Invalid bulk delete target.')
    model = get_model(table_name)
    if model is None:
        raise ValueError(f'Unknown bulk delete table: {table_name}.')
    check_bulk_delete_permissions(
        collection, agent.specifyuser, model,
        from_query=not ids and record_set_id is None,
        from_record_set=record_set_id is not None,
    )

    if record_set_id is not None:
        if not target_digest:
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
    ids = _checked_delete_ids(collection, model, ids, lock=True)
    blockers, related_ids = bulk_delete_impact(collection, agent.specifyuser, model, ids, lock=True)
    if blockers:
        raise ProtectedError('Bulk deletion is blocked.', set())
    if related_record_digest(related_ids) != related_digest:
        raise ValueError('Related records changed after the deletion check.')

    # An explicit selection skips query execution. Scope each lookup as well
    # so an ID from another collection aborts the transaction.
    targets = _deletion_targets(collection, model)
    total = len(ids)
    if total > 1 and is_tree_table(model.specify_model):
        # A parent cascades to its descendants. Delete selected descendants
        # first so each selected node is checked and audited exactly once.
        ids = list(
            targets.select_for_update().filter(pk__in=ids)
            .order_by('-rankid', 'pk').values_list('pk', flat=True)
        )
        if len(ids) != total:
            raise Http404
    for current, record_id in enumerate(ids, start=1):
        # delete_resource raises an exception on failure, causing
        # the entire transaction to roll back.
        delete_resource(collection, agent, targets, record_id, None)
        if progress is not None:
            progress(current, total)
    return total
