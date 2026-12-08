"""
Restore indexes, unique constraints and foreign keys that are declared by the
Specify models but missing from the database.

On MySQL 8, specify.0001_initial used to fail with error 1071 ("Specified key was
too long") when creating localityNameIDX, because LocalityName is varchar(1024)
and InnoDB keys are limited to 3072 bytes. MySQL DDL is not transactional, so the
tables created before the failure were kept, and the docker entrypoint
(base_specify_migration --use-override) then recorded 0001 as applied. Every
operation after the failure point in 0001 (indexes and unique_together) and all
deferred SQL (foreign keys and db_index indexes) was never run, leaving databases
where most lookups are full table scans.

A database is treated as affected when localityNameIDX is missing, or when any
foreign key or unique constraint declared by the models is missing. This also
catches an install that was interrupted after 0001 created localityNameIDX but
before Django ran its deferred foreign keys, and a repair whose unique constraint
was blocked by duplicate rows. Healthy databases, including those upgraded from
Specify 6, have all of these, so they are left untouched.

localityNameIDX is created last, and only when every other repair succeeded. If a
unique constraint or foreign key cannot be created because of existing data
(duplicate values or orphaned references), the remaining repairs still run, then
SchemaRepairIncomplete is raised so the migration is not recorded as applied and
is retried on the next start, once the data has been corrected.
"""
import logging

from django.db import DatabaseError

logger = logging.getLogger(__name__)

SIGNATURE_TABLE = "locality"
SIGNATURE_INDEX = "localityNameIDX"

# Unique constraints still declared on the models but deliberately dropped from the
# database by later migrations. businessrules.0003_catnum_constraint replaces the
# catalog number constraint with a configurable uniqueness rule.
DROPPED_UNIQUE_CONSTRAINTS = {
    ("collectionobject", frozenset(("collectionid", "catalognumber"))),
}

# MySQL/MariaDB errors raised when existing data prevents a constraint from being
# created: duplicate values (1062, 1022) and orphaned references (1452, 1216).
DATA_CONFLICT_ERRORS = {1022, 1062, 1216, 1452}

# Indexes on varchar(1024) columns need a prefix to fit InnoDB's key limit.
PREFIX_INDEX_SQL = {
    ("locality", "localityNameIDX"): "CREATE INDEX `localityNameIDX` ON `locality` (`LocalityName`(768))",
    ("container", "ContainerNameIDX"): "CREATE INDEX `ContainerNameIDX` ON `container` (`Name`(768))",
    ("agentidentifier", "agentidentifier_identifier_idx"):
        "CREATE INDEX `agentidentifier_identifier_idx` ON `agentidentifier` (`Identifier`(768))",
}

INDEX, UNIQUE, FOREIGN_KEY, SIGNATURE = "index", "unique", "foreign key", "signature"


class SchemaRepairIncomplete(Exception):
    """Raised when existing data prevented some constraints from being restored."""

    def __init__(self, report):
        self.report = report
        failed = "\n".join(f"  - {description}: {error}" for description, error in report["failed"])
        super().__init__(
            f"Restored {len(report['applied'])} of {len(report['planned'])} missing schema objects, "
            f"but {len(report['failed'])} could not be created because of existing data:\n{failed}\n"
            "Correct the duplicate or orphaned rows listed above. The migration has not been "
            "recorded as applied and will resume where it stopped on the next run."
        )


def _constraints(connection, table):
    with connection.cursor() as cursor:
        return connection.introspection.get_constraints(cursor, table)


def _lower(columns):
    return [c.lower() for c in columns]


def _has_index(constraints, columns, name=None):
    """True if an index with this name, or a non-unique index on exactly these columns, exists."""
    if name is not None and name in constraints:
        return True
    wanted = _lower(columns)
    return any(
        _lower(c["columns"]) == wanted
        for c in constraints.values()
        if (c["index"] or c["foreign_key"]) and not (c["unique"] or c["primary_key"])
    )


def _has_unique(constraints, columns):
    wanted = sorted(_lower(columns))
    return any(c["unique"] and sorted(_lower(c["columns"])) == wanted for c in constraints.values())


def _has_foreign_key(constraints, column):
    return any(c["foreign_key"] and _lower(c["columns"]) == [column.lower()] for c in constraints.values())


def _plan(apps, schema_editor):
    """Return (kind, description, sql) for every missing index, unique constraint and
    foreign key, in the order they should be created. The signature index is last."""
    connection = schema_editor.connection
    tables = set(connection.introspection.table_names())
    models = [
        m for m in apps.get_app_config("specify").get_models()
        if m._meta.managed and not m._meta.proxy and m._meta.db_table in tables
    ]
    indexes, uniques, foreign_keys, signature = [], [], [], []
    for model in models:
        meta = model._meta
        table = meta.db_table
        existing = _constraints(connection, table)

        for field in meta.local_fields:
            if field.db_index and not field.unique and not field.remote_field and not _has_index(existing, [field.column]):
                for sql in schema_editor._field_indexes_sql(model, field):
                    indexes.append((INDEX, f"index {table}({field.column})", str(sql)))

        for index in meta.indexes:
            columns = [meta.get_field(name.lstrip("-")).column for name in index.fields]
            if not _has_index(existing, columns, index.name):
                sql = PREFIX_INDEX_SQL.get((table, index.name)) or str(index.create_sql(model, schema_editor))
                if (table, index.name) == (SIGNATURE_TABLE, SIGNATURE_INDEX):
                    signature.append((SIGNATURE, f"index {index.name} on {table}", sql))
                else:
                    indexes.append((INDEX, f"index {index.name} on {table}", sql))

        for field_names in meta.unique_together:
            fields = [meta.get_field(name) for name in field_names]
            # Compare as a set, as _has_unique does, so column order does not matter.
            if (table, frozenset(_lower(f.column for f in fields))) in DROPPED_UNIQUE_CONSTRAINTS:
                continue
            if not _has_unique(existing, [f.column for f in fields]):
                uniques.append((UNIQUE, f"unique {table}{tuple(f.column for f in fields)}",
                                str(schema_editor._create_unique_sql(model, fields))))

        for field in meta.local_fields:
            if field.unique and not field.primary_key and not _has_unique(existing, [field.column]):
                uniques.append((UNIQUE, f"unique {table}({field.column})",
                                str(schema_editor._create_unique_sql(model, [field]))))

        for field in meta.local_fields:
            if (field.remote_field and field.db_constraint
                    and field.remote_field.model._meta.db_table in tables
                    and not _has_foreign_key(existing, field.column)):
                foreign_keys.append((FOREIGN_KEY, f"foreign key {table}.{field.column}",
                                     str(schema_editor._create_fk_sql(model, field, "_fk_%(to_table)s_%(to_column)s"))))
    return indexes + uniques + foreign_keys + signature


def _is_affected(plan):
    # Unique constraints and foreign keys are the objects existing data can block, so
    # counting them keeps a blocked repair pending until it succeeds, even when the
    # signature index is already present.
    return any(kind in (SIGNATURE, FOREIGN_KEY, UNIQUE) for kind, _, _ in plan)


def needs_repair(connection, apps=None):
    """True if the database shows the partial 0001 failure (see module docstring)."""
    if SIGNATURE_TABLE not in connection.introspection.table_names():
        return False
    if apps is None:
        from django.apps import apps
    with connection.schema_editor(atomic=False) as editor:
        return _is_affected(_plan(apps, editor))


def _error_code(error):
    for candidate in (error, error.__cause__):
        args = getattr(candidate, "args", ())
        if args and isinstance(args[0], int):
            return args[0]
    return None


def restore_missing_constraints(apps, schema_editor, dry_run=False, force=False):
    """
    Create missing indexes, then unique constraints, then foreign keys, then the
    signature index.

    Statements that fail because of existing data (duplicate values or orphaned
    references) are logged and skipped so the rest of the repair still runs. If any
    were skipped, the signature index is not created and SchemaRepairIncomplete is
    raised. Any other database error, such as a lock wait timeout or a lost
    connection, is raised immediately. Either way the migration is not recorded as
    applied, and the next attempt resumes where this one stopped.

    Returns a dict of planned, applied and failed items.
    """
    report = {"planned": [], "applied": [], "failed": []}
    plan = _plan(apps, schema_editor)
    if not force and (SIGNATURE_TABLE not in schema_editor.connection.introspection.table_names()
                      or not _is_affected(plan)):
        logger.info("Schema constraints are intact; nothing to restore.")
        return report
    report["planned"] = [(description, sql) for _, description, sql in plan]
    if dry_run:
        return report

    for kind, description, sql in plan:
        if kind == SIGNATURE and report["failed"]:
            break
        try:
            schema_editor.execute(sql)
            report["applied"].append(description)
        except DatabaseError as e:
            if _error_code(e) not in DATA_CONFLICT_ERRORS:
                raise
            logger.warning("Could not restore %s because of existing data: %s", description, e)
            report["failed"].append((description, str(e)))

    logger.info(
        "Restored %d of %d missing schema objects (%d blocked by existing data).",
        len(report["applied"]), len(report["planned"]), len(report["failed"]),
    )
    if report["failed"]:
        raise SchemaRepairIncomplete(report)
    return report
