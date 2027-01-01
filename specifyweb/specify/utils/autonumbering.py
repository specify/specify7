"""
Autonumbering logic
"""

import logging
import re
from collections import defaultdict
from collections.abc import Callable, Sequence
from contextlib import closing

from django.db import connection, transaction

from specifyweb.backend.permissions.permissions import shared_numbering_checker
from specifyweb.specify import models
from specifyweb.specify.datamodel import Table
from specifyweb.specify.models_utils.lock_tables import LockDispatcher
from specifyweb.specify.utils.scoping import Scoping

from .uiformatters import FormatMismatch, ScopedFormatter, UIFormatter, get_uiformatters

logger = logging.getLogger(__name__)


def autonumber_and_save(collection, user, obj) -> None:
    pending, _ = prepare_formatted_fields(collection, user, obj)
    if pending:
        do_autonumbering(collection, obj, pending, user=user)
    elif hasattr(obj, "_requires_collection_user"):
        obj.save(collection=collection, user=user)
    else:
        obj.save()


def prepare_formatted_fields(
    collection, user, obj, changed_fields: set[str] | None = None
) -> tuple[list[tuple[UIFormatter, Sequence[str]]], set[str]]:
    """Normalize manual values and collect sequence requests before saving."""
    pending = []
    normalized = set()
    # Only validate populated edits. Changing a type alone must never renumber a record.
    if changed_fields is not None:
        changed_fields = {name for name in changed_fields if vars(obj).get(name) not in (None, '')}
    for formatter in get_uiformatters(collection, obj, user, changed_fields):
        field_name = formatter.field_name.lower()
        value = getattr(obj, field_name)
        if value in (None, ''):
            continue
        try:
            selected, parsed = formatter.parse_input(value)
        except FormatMismatch:
            # Preserve permissive single-format edits on legacy records.
            if changed_fields is None or formatter.alternatives:
                raise
            continue
        if selected.needs_autonumber(parsed):
            pending.append((selected, parsed))
            normalized.add(field_name)
        else:
            canonical = selected.canonicalize(parsed)
            if canonical != value:
                setattr(obj, field_name, canonical)
                normalized.add(field_name)
    return pending, normalized


class AutonumberingLockDispatcher(LockDispatcher):
    def __init__(self):
        lock_prefix = "autonumbering"
        super().__init__(lock_prefix=lock_prefix, case_sensitive_names=False)

        # The database serializes writers. Only unsaved siblings need reservations.
        self.reserved: dict[tuple[str, str, str, int], set[str]] = defaultdict(set)

    def highest_stored_value(self,
                             table_name: str,
                             field_name: str,
                             auto_num_regex: str,
                             scope_name: str,
                             scope_id: int, *, numeric=False) -> str | None:
        # Different requests (01-## and ##-##) can allocate the same identifier.
        scope = (table_name, field_name, scope_name, scope_id)
        candidates = [value for value in self.reserved.get(scope, ())
                      if re.fullmatch(auto_num_regex, value)]
        return max(candidates, key=int if numeric else str, default=None)

    def reserve(self, table_name: str, field_name: str, scope_name: str, scope_id: int, value: str):
        self.reserved[table_name, field_name, scope_name, scope_id].add(value)


def lock_numbering_scope(collection, model):
    scope_type = Scoping.scope_type_from_class(model)
    scope = Scoping.get_hierarchy_model(collection, scope_type)
    if not connection.in_atomic_block:
        return scope_type, scope

    # Hold the local scope and all its shared schemes until commit. Different
    # formatter names can allocate from the same mask, even on the first save.
    scope._meta.model.objects.select_for_update().only('pk').get(pk=scope.pk)
    schemes = getattr(scope, 'numberingschemes', None)
    if schemes is not None:
        ids = list(schemes.values_list('pk', flat=True))
        list(models.Autonumberingscheme.objects.select_for_update()
             .filter(pk__in=ids).order_by('pk').values_list('pk', flat=True))
    return scope_type, scope


def _current_maximum(candidates, field_name, order_key):
    # A repeatable-read snapshot can miss recent commits, while a separate
    # reader cannot see our edits. Verify the higher candidate by primary key.
    with closing(connection.copy()) as reader, reader.cursor() as cursor:
        snapshot_isolation = False
        if connection.mysql_is_mariadb:
            cursor.execute("SHOW VARIABLES LIKE 'innodb_snapshot_isolation'")
            snapshot_isolation = cursor.fetchone() is not None
        while True:
            top = candidates.values_list('pk', field_name)[:1]
            cursor.execute(*top.query.sql_with_params())
            rows = [row for row in (cursor.fetchone(), top.first()) if row]
            if not rows:
                return None
            pk, value = max(rows, key=lambda row: order_key(row[1]))
            match = {'pk': pk, field_name: value}
            current = candidates.filter(**match).select_for_update()
            sql, params = current.values_list('pk')[:1].query.sql_with_params()
            # Avoid MariaDB error 1020 on stale rows only for this statement.
            if snapshot_isolation:
                sql = 'SET STATEMENT innodb_snapshot_isolation=OFF FOR ' + sql
            with connection.cursor() as current_cursor:
                current_cursor.execute(sql, params)
                if current_cursor.fetchone():
                    return value
            candidates = candidates.exclude(**match)


def highest_autonumbering_value(
    collection, model, formatter: UIFormatter, values: Sequence[str],
    get_lock_dispatcher: Callable[[], AutonumberingLockDispatcher] | None = None,
    wait_for_lock=10,
    *, check_shared: Callable[[str, set[int]], None] | None = None,
) -> str:
    """Preview the next identifier, or reserve it when given a dispatcher."""
    if not formatter.needs_autonumber(values):
        raise ValueError(f"Formatter {formatter.format_name} does not need autonumbering with {values}")

    locks = get_lock_dispatcher() if get_lock_dispatcher else None
    field = formatter.field_name.lower()
    request = formatter.fillin_year(values)
    order_key = int if formatter.numeric_catalog else str
    if locks is not None:
        scope_type, scope = lock_numbering_scope(collection, model)
        locks.acquire(model._meta.db_table, timeout=wait_for_lock)

    candidates = formatter.autonumber_queryset(collection, model, request, check_shared)
    if (locks is not None and connection.in_atomic_block and connection.vendor == 'mysql'
            and connection.isolation_level != 'read committed'):
        largest = _current_maximum(candidates, field, order_key)
    else:
        largest = candidates.values_list(field, flat=True).first()

    if locks is not None:
        reserved = locks.highest_stored_value(
            model._meta.db_table, field, formatter.autonumber_regexp(request),
            scope_type.name, scope.id, numeric=formatter.numeric_catalog)
        largest = max(filter(None, (largest, reserved)), key=order_key, default=None)

    parts = (formatter.fill_vals_no_prior(request) if largest is None
             else formatter.fill_vals_after(largest, request))
    number = ''.join(parts)
    if locks is not None and locks.in_context:
        locks.reserve(model._meta.db_table, field, scope_type.name, scope.id, number)
    return number


def scoped_formatter(
    formatter: UIFormatter | None,
    collection,
    get_lock_dispatcher: Callable[[], AutonumberingLockDispatcher] | None = None,
    *, user=None, defer_numbering: bool = False,
) -> ScopedFormatter | None:
    if formatter is None:
        return None

    def parse(table: Table, value: str) -> str:
        selected, parts = formatter.parse_input(value)
        if defer_numbering or not selected.needs_autonumber(parts):
            return selected.canonicalize(parts)
        model = getattr(models, table.django_name)
        return highest_autonumbering_value(
            collection, model, selected, parts,
            get_lock_dispatcher=get_lock_dispatcher,
            check_shared=shared_numbering_checker(user, model, selected.field_name.lower()),
        )

    return parse


@transaction.atomic
def do_autonumbering(
    collection, obj, fields: list[tuple[UIFormatter, Sequence[str]]], *, user=None
) -> None:
    assign_autonumbers(collection, obj, fields, user=user)
    obj.save()


def assign_autonumbers(
    collection, obj, fields: list[tuple[UIFormatter, Sequence[str]]], *, user=None
) -> None:
    """Assign identifiers inside the caller's save transaction."""
    logger.debug("autonumbering %s fields: %s", obj, fields)

    with AutonumberingLockDispatcher() as locks:
        for formatter, vals in fields:
            new_field_value = highest_autonumbering_value(
                collection,
                obj.__class__,
                formatter,
                vals,
                get_lock_dispatcher=lambda: locks,
                check_shared=shared_numbering_checker(user, obj.__class__, formatter.field_name.lower())
                if user is not None else None,
            )
            setattr(obj, formatter.field_name.lower(), new_field_value)
