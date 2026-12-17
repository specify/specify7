import logging
import re

from datetime import datetime, timedelta
from collections import namedtuple, deque
from typing import TypedDict, Iterable, Callable, Any
from functools import reduce

from django.db.models import Q
from sqlalchemy import sql, Table as SQLTable, or_, and_, literal, select
from sqlalchemy.orm import aliased
from sqlalchemy.orm.query import Query

from specifyweb.backend.inheritance.utils import get_cat_num_inheritance_setting, get_parent_cat_num_inheritance_setting
from specifyweb.backend.stored_queries.utils import QueryfieldOperation
from specifyweb.specify.utils.uiformatters import get_uiformatter
from specifyweb.specify.datamodel import datamodel, is_tree_table
from specifyweb.specify.models_utils.load_datamodel import Field, Relationship, Table
from specifyweb.specify.models import Collectionobject, Collectionobjectgroupjoin, Component
from specifyweb.backend.stored_queries.models import models_by_tableid, CollectionObject as sq_CollectionObject, Component as sq_Component

from . import models
from .query_ops import QueryOps
from .tree_rank import TreeRankQuery

logger = logging.getLogger(__name__)

# The stringid is a structure consisting of three fields seperated by '.':
# (1) the join path to the specify field.
# (2) the name of the table containing the field.
# (3) name of the specify field.
STRINGID_RE = re.compile(r"^([^\.]*)\.([^\.]*)\.(.*)$")

# A date field name can be suffixed with 'numericday', 'numericmonth' or 'numericyear'
# to request a filter on that subportion of the date.
DATE_PART_RE = re.compile(r"(.*)((NumericDay)|(NumericMonth)|(NumericYear))$")

# Precalculated fields that are not in the database. Map from table name to field name.
PRECALCULATED_FIELDS = {
    "CollectionObject": "age",
}

TREE_TABLE_NAMES = {
    table.name.lower() for table in datamodel.tables if is_tree_table(table)
}

class SpQueryAttrs(TypedDict):
    tablelist: str
    stringid: str
    fieldname: str
    isrelfld: bool


def extract_date_part(fieldname: str) -> tuple[str, str | None]:
    match = DATE_PART_RE.match(fieldname)
    if match:
        fieldname, date_part = match.groups()[:2]
        date_part = date_part.replace("Numeric", "")
    else:
        date_part = None
    return fieldname, date_part


def make_table_list(fs: "QueryFieldSpec"):
    path = (
        fs.join_path if not fs.join_path or fs.is_relationship() else fs.join_path[:-1]
    )
    first = [str(fs.root_table.tableId)]

    def field_to_elem(field):
        related_model = datamodel.get_table(field.relatedModelName)
        if field.relatedModelName.lower() == field.name.lower():
            return str(related_model.tableId)
        else:
            return "%d-%s" % (related_model.tableId, field.name.lower())

    rest = [field_to_elem(f) for f in path if not isinstance(f, TreeRankQuery)]
    return ",".join(first + rest)


def make_tree_fieldnames(table: Table, reverse: bool = False) -> dict:
    mapping = {"ID": table.idFieldName.lower(), "": "name"}
    if reverse:
        return {value: key for (key, value) in mapping.items()}
    return mapping


def find_tree_and_field(table: Table, fieldname: str) -> tuple[None, None] | tuple[str, str]:
    fieldname = fieldname.strip()
    if fieldname == "":
        return None, None
    
    tree_rank_and_field = fieldname.split(" ")
    mapping = make_tree_fieldnames(table)

    if len(tree_rank_and_field) == 1:
        return tree_rank_and_field[0], mapping[""]
    
    # Handles case where rank name contains spaces
    field = tree_rank_and_field[-1]
    if table.get_field(field) or field in mapping:
        tree_rank = " ".join(tree_rank_and_field[:-1])
    else:
        # Edge case: rank name contains spaces, and no field exists (ie: fullname query)
        tree_rank = " ".join(tree_rank_and_field)
        field = ""
    
    return tree_rank, mapping.get(field, field)


def make_stringid(fs: "QueryFieldSpec", table_list: list[str]) -> tuple[list[str], str, str]:
    tree_ranks = [f.name for f in fs.join_path if isinstance(f, TreeRankQuery)]
    if tree_ranks:
        field_name = tree_ranks
        reverse = make_tree_fieldnames(fs.table, reverse=True)
        last_field_name = fs.join_path[-1].name
        field_name = " ".join(
            [*field_name, reverse.get(last_field_name.lower(), last_field_name)]
        )
    else:
        # BUG: Malformed previous stringids are rejected. they desrve it.
        field_name = fs.join_path[-1].name if fs.join_path else ""
    if fs.date_part is not None and fs.date_part != "Full Date":
        field_name += "Numeric" + fs.date_part
    return table_list, fs.table.name.lower(), field_name.strip()


def null_safe_not(field_expr, predicate):

    """Return a NOT clause that still matches NULL values on the target field.

    SQL's ``NOT IN`` and similar predicates exclude rows where the filtered column
    is ``NULL``. Historical Specify 6 behaviour (and user expectation) is to keep
    those "empty" rows when a negated filter is applied.  This helper wraps the
    negated predicate in an OR that explicitly re-includes NULL rows for the
    relevant field expression.

    """
    if predicate is None or isinstance(predicate, Query):
        return predicate
    target = field_expr if field_expr is not None else getattr(predicate, "left", None)
    if target is None:
        return sql.not_(predicate)
    return sql.or_(target.is_(None), sql.not_(predicate))


QueryNode = Field | Relationship | TreeRankQuery
FieldSpecJoinPath = tuple[QueryNode, ...]


class QueryFieldSpec(
    namedtuple(
        "QueryFieldSpec",
        "root_table root_sql_table join_path table date_part tree_rank tree_field",
    )
):
    root_table: Table
    root_sql_table: SQLTable
    join_path: FieldSpecJoinPath
    table: Table
    date_part: str | None
    tree_rank: str | None
    tree_field: str | None

    @classmethod
    def from_path(cls, path_in: Iterable[str], add_id: bool=False):
        path = deque(path_in)
        root_table = datamodel.get_table(path.popleft(), strict=True)

        join_path = []
        node = root_table
        while len(path) > 0:
            fieldname = path.popleft()
            field = node.get_field(fieldname, strict=True)
            join_path.append(field)
            if field.is_relationship:
                node = datamodel.get_table(field.relatedModelName)
            else:
                assert len(path) == 0
                assert not add_id

        if add_id:
            join_path.append(node.idField)

        return cls(
            root_table=root_table,
            root_sql_table=getattr(models, root_table.name),
            join_path=tuple(join_path),
            table=node,
            date_part=(
                "Full Date" if (join_path and join_path[-1].is_temporal()) else None
            ),
            tree_rank=None,
            tree_field=None,
        )

    @classmethod
    def from_stringid(cls, stringid: str, is_relation: bool):
        path_str, table_name, field_name = STRINGID_RE.match(stringid).groups()
        path = deque(path_str.split(","))
        root_table = datamodel.get_table_by_id(int(path.popleft()))

        join_path = []
        node = root_table
        extracted_fieldname, date_part = extract_date_part(field_name)
        path_elems = list(path)
        for idx, elem in enumerate(path_elems):
            try:
                tableid, fieldname = elem.split("-")
            except ValueError:
                tableid, fieldname = elem, None
            table = datamodel.get_table_by_id(int(tableid))
            field = (
                node.get_field(fieldname) if fieldname else node.get_field(table.name)
            )
            if (
                is_relation
                and idx == len(path_elems) - 1
                and (fieldname is not None or table.name.lower() in TREE_TABLE_NAMES)
                and isinstance(field, Relationship)
                and field.name.lower() == extracted_fieldname.lower()
            ):
                break
            join_path.append(field)
            node = table

        if is_relation:
            relation = None
            if join_path and isinstance(join_path[-1], Relationship):
                last_relation = join_path[-1]
                related_table = datamodel.get_table(
                    last_relation.relatedModelName, strict=True
                )
                if related_table.name.lower() == table_name.lower():
                    relation = last_relation

            if relation is None:
                relation = node.get_field(extracted_fieldname, strict=False)
                if isinstance(relation, Relationship):
                    join_path.append(relation)
                    node = datamodel.get_table(relation.relatedModelName, strict=True)
                else:
                    relation = None

            if relation is not None:
                # When extracted_fieldname matches the table name but no
                # actual field exists on the target table (e.g.
                # "locality.locality"), this is a legacy sentinel indicating a
                # formatted tree rank, not a normal relation.  Fall through so
                # the tree_rank logic below can handle it.
                result = cls(
                    root_table=root_table,
                    root_sql_table=getattr(models, root_table.name),
                    join_path=tuple(join_path),
                    table=node,
                    date_part=None,
                    tree_rank=None,
                    tree_field=relation,
                )
                logger.debug(
                    "parsed %s (is_relation %s) to %s. extracted_fieldname = %s",
                    stringid,
                    is_relation,
                    result,
                    extracted_fieldname,
                )
                return result

        relation_already_in_path = (
            is_relation
            and len(join_path) > 0
            and isinstance(join_path[-1], Relationship)
            and join_path[-1].type not in {"many-to-one", "one-to-one"}
            and join_path[-1].name.lower() == extracted_fieldname.lower()
        )
        field = (
            None
            if relation_already_in_path
            else node.get_field(extracted_fieldname, strict=False)
        )

        tree_rank_name = None
        if (
            field is None
            and is_relation
            and not is_tree_table(node)
            and extracted_fieldname.lower() == table_name.lower() == node.name.lower()
        ):
            # Legacy relation stringids like "locality.locality" serialize the current related table as a formatted
            # step, not as an actual field on that table.
            # Preserve that sentinel so nested formatted relations keep the same row plan shape, without treating
            # arbitrary unknown fields on non-tree tables as tree ranks.
            tree_rank_name = extracted_fieldname
            join_path.append(TreeRankQuery.create(tree_rank_name, node.name))
        elif (
            field is None
            and is_tree_table(node)
            and not relation_already_in_path
        ):  # try finding tree only on tree tables
            tree_rank_name, field = find_tree_and_field(node, extracted_fieldname)
            if tree_rank_name:
                tree_rank = TreeRankQuery.create(
                    tree_rank_name,
                    node.name
                )
                # doesn't make sense to query across ranks of trees. no, it doesn't block a theoretical query like family -> continent
                join_path.append(tree_rank)
                assert field is not None
                field = node.get_field(field)

        if field is not None:
            join_path.append(field)
            if field.is_temporal() and date_part is None:
                date_part = "Full Date"

        result = cls(
            root_table=root_table,
            root_sql_table=getattr(models, root_table.name),
            join_path=tuple(join_path),
            table=node,
            date_part=date_part,
            tree_rank=tree_rank_name,
            tree_field=field,
        )

        logger.debug(
            "parsed %s (is_relation %s) to %s. extracted_fieldname = %s",
            stringid,
            is_relation,
            result,
            extracted_fieldname,
        )
        return result

    def __init__(self, *args, **kwargs):
        self.validate()

    @property
    def sql_table(self):
        specify_table_id = self.table.tableId
        return models_by_tableid[specify_table_id]


    def get_first_tree_rank(self):
        for node in list(self.join_path):
            if isinstance(node, TreeRankQuery):
                return node
        return None


    def is_any_rank(self):
        """
        This helper functions returns whether the QueryFieldSpec maps to a tree
        table, but does not map to a specific rank.
        In other words, this checks whether the QueryFieldSpec maps to the tree
        through a direct relationship.
        In the frontend application, this is the equivalent of checking if the
        field maps to some (any rank).
        """
        return is_tree_table(self.table) and not self.contains_tree_rank()

    def contains_tree_rank(self):
        return self.get_first_tree_rank() is not None

    def search_synonym_candidate_filters(self, original_field, operation_function: Callable[[Any, Any], Any], filter_value):
        """
        Given some SQLAlchemy InstrumentedAttribute called original_field, a
        callable that accepts an InstrumentedAttribute and filter value (see
        the QueryOps class in stored_queries/query_ops.py) called
        operation_function, and some given value for a filter called
        filter_value, this function returns the filters that can be added to a
        SQLAlchemy query to fufill a Search Synonyms request.

        This function assumes the current QueryFieldSpec points to a tree
        table, is not a specific rank, and that original_field is a field on
        the target tree table.

        When Search Synonyms is enabled on a Query, and some direct
        relationship to a tree that is not a specific rank contains a filter,
        alongside searching the requested node we also search:
            - Nodes that are synonyms of the current node
            - The node the current node is a synonym of
        We return the current node if any four of the provided filters return a
        match.

        For more informaiton on Search Synonyms, see:
            https://github.com/specify/specify7/issues/8847
        """
        field_name = original_field.key
        # original_table is a reference to the alias of the tree table for the
        # "current node"
        original_table = original_field.class_
        synonym_table = aliased(self.sql_table)
        synonym_field = getattr(synonym_table, field_name)
        synonym_filter = (
            select(literal("1"))
            .select_from(synonym_table)
            .where(
                and_(
                    synonym_table.AcceptedID == original_table._id,
                    operation_function(synonym_field, filter_value)
                )
            )
            .exists()
        )
        accepted_table = aliased(self.sql_table)
        accepted_field = getattr(accepted_table, field_name)
        accepted_filter = (
            select(literal("1"))
            .select_from(accepted_table)
            .where(
                and_(
                    accepted_table._id == original_table.AcceptedID,
                    operation_function(accepted_field, filter_value)
                )
            )
            .exists()
        )
        # FEAT: Uncomment the following to allow Search Synonyms to also check nodes that are synonyms of the current node's synonym.
        # See #8847
        # accepted_siblings = aliased(self.sql_table)
        # accepted_siblings_field = getattr(accepted_siblings, original_field.key)
        # accepted_siblings_filter = (
        #     select(literal("1"))
        #     .select_from(accepted_siblings)
        #     .where(
        #         and_(
        #             accepted_siblings.AcceptedID == original_field.class_.AcceptedID,
        #             operation_function(accepted_siblings_field, filter_value)
        #         )
        #     )
        #     .exists()
        # )
        return [synonym_filter, accepted_filter]

    def validate(self):
        valid_date_parts = ("Full Date", "Day", "Month", "Year", None)
        assert self.is_temporal() or self.date_part is None
        if self.date_part not in valid_date_parts:
            raise AssertionError(
                f"Invalid date part '{self.date_part}'. Expected one of {valid_date_parts}",
                {
                    "datePart": self.date_part,
                    "validDateParts": str(valid_date_parts),
                    "localizationKey": "invalidDatePart",
                },
            )

    def to_spquery_attrs(self) ->SpQueryAttrs:
        table_list = make_table_list(self)
        stringid = make_stringid(self, table_list)

        return {
            "tablelist": table_list,
            "stringid": ".".join(stringid),
            "fieldname": stringid[-1],
            "isrelfld": self.is_relationship(),
        }

    def to_stringid(self) -> str:
        table_list = make_table_list(self)
        return ".".join(make_stringid(self, table_list))

    def get_field(self):
        try:
            return self.join_path[-1]
        except IndexError:
            return None

    def is_relationship(self):
        return self.get_field() is not None and self.get_field().is_relationship

    def is_temporal(self):
        field = self.get_field()
        return field is not None and field.is_temporal()

    def is_json(self):
        field = self.get_field()
        return field is not None and field.type == "json"

    def build_join(self, query, join_path):
        return query.build_join(self.root_table, self.root_sql_table, join_path)

    def is_auditlog_obj_format_field(self, formatauditobjs):
        return (
            formatauditobjs
            and self.join_path
            and self.table.name.lower() == "spauditlog"
            and self.get_field().name.lower() in ["oldvalue", "newvalue"]
        )

    def is_specify_username_end(self):
        # TODO: Add unit tests.
        return (
            self.join_path
            and self.table.name.lower() == "specifyuser"
            and self.join_path[-1].name == "name"
        )

    def needs_formatted(self):
        return len(self.join_path) == 0 or self.is_relationship()

    def apply_filter(
        self,
        query,
        orm_field,
        field,
        table,
        value=None,
        op_num=None,
        negate=False,
        strict=False,
        formatter=None,
        collection=None,
        user=None,
        search_synonyms=False
    ):
        no_filter = op_num is None or (
            self.tree_rank is None and self.get_field() is None
        )
        if no_filter == True:
            return query, orm_field, None

        if isinstance(value, QueryFieldSpec):
            _, other_field, _ = value.add_to_query(query, search_synonyms=search_synonyms)
            uiformatter = None
            value = other_field
        else:
            uiformatter = field and get_uiformatter(
                query.collection, table.name, field.name, formatter, user
            )

        query_op = QueryOps(uiformatter)
        op = query_op.by_op_num(op_num)
        mod_orm_field = orm_field
        if query_op.is_precalculated(op_num):
            f = op(
                orm_field, value, query, is_strict=strict
            )
            # Needed if using op_age_range_simple
            # REFACTOR: check if this is needed anymore. If this can ever
            # be a Query, rather than a Select construct
            if isinstance(f, Query):
                original_columns = query.query.column_descriptions
                added_columns = f.column_descriptions[len(original_columns):]
                orm_field = None
                if added_columns:
                    # Let add_fields_to_query handle display, position and sorting.
                    [computed_column] = added_columns
                    orm_field = computed_column["expr"]

                    f = f.with_only_columns(*(
                        column["expr"] for column in original_columns
                    ))
                query = query._replace(query=f)
                return query, orm_field, None
        else:
            op, mod_orm_field, value = apply_special_filter_cases(
                orm_field,
                field,
                table,
                value,
                op,
                op_num,
                uiformatter,
                collection,
                user
            )
            f = op(mod_orm_field, value)

        if search_synonyms and self.is_any_rank():
            search_synonym_candidates = self.search_synonym_candidate_filters(
                original_field=orm_field,
                operation_function=op,
                filter_value=value
            )
            f = reduce(or_, [f, *search_synonym_candidates])

        NULL_SAFE_NEGATE_OPS = {
            QueryfieldOperation.EQUALS.value,
            QueryfieldOperation.IN.value,
            QueryfieldOperation.CONTAINS.value
        }

        if negate:
            if op_num in NULL_SAFE_NEGATE_OPS:
                field_expr = mod_orm_field if mod_orm_field is not None else orm_field
                predicate = null_safe_not(field_expr, f)
            else:
                predicate = sql.not_(f)
        else:
            predicate = f

        return query, orm_field, predicate

    def add_to_query(
        self,
        query,
        value=None,
        op_num=None,
        negate=False,
        formatter=None,
        formatauditobjs=False,
        strict=False,
        collection=None,
        user=None,
        search_synonyms=False
    ):
        # print "############################################################################"
        # print "formatauditobjs " + str(formatauditobjs)
        # if self.get_field() is not None:
        #    print "field name " + self.get_field().name
        # print "is auditlog obj format field = " + str(self.is_auditlog_obj_format_field(formatauditobjs))
        # print "############################################################################"
        query, orm_field, field, table = self.add_spec_to_query(query, formatter)
        if orm_field is None:
            return query, None, None
        return self.apply_filter(
            query,
            orm_field,
            field,
            table,
            value,
            op_num,
            negate,
            strict=strict,
            formatter=formatter,
            collection=collection,
            user=user,
            search_synonyms=search_synonyms
        )

    def add_spec_to_query(
        self, query, formatter=None, aggregator=None, cycle_detector=[]
    ):

        if self.get_field() is None:
            return (
                *query.objectformatter.objformat(query, self.root_sql_table, formatter),
                None,
                self.root_table,
            )

        if self.is_relationship():
            # will be formatting or aggregating related objects
            if self.get_field().type in {"many-to-one", "one-to-one"}:
                query, orm_model, table, field = self.build_join(query, self.join_path)
                query, orm_field = query.objectformatter.objformat(
                    query, orm_model, formatter, cycle_detector
                )
            else:
                query, orm_model, table, field = self.build_join(
                    query, self.join_path[:-1]
                )
                orm_field = query.objectformatter.aggregate(
                    query,
                    self.get_field(),
                    orm_model,
                    aggregator or formatter,
                    cycle_detector,
                )
        else:
            query, orm_model, table, field = self.build_join(query, self.join_path)
            # We'll handle specific tree ranks after the primary query is
            # constructed
            # See handle_tree_ranks in the QueryConstruct class (in
            # query_construct_model.py)
            if isinstance(field, TreeRankQuery):
                return query, orm_model, table, field
            try:
                field_name = self.get_field().name
                orm_field = getattr(orm_model, field_name)
            except AttributeError:
                if table.name in PRECALCULATED_FIELDS:
                    field_name = PRECALCULATED_FIELDS[table.name]
                    # Replace with recordId, future just remove column from results
                    orm_field = orm_model._id
                else:
                    raise

            if field.is_temporal() and self.date_part != "Full Date":
                precision_field_name = field.name + "Precision"
                precision_field = getattr(orm_model, precision_field_name, None)
                if precision_field is not None:
                    if self.date_part == "Day":
                        # only return day if precision is 1 (full date)
                        orm_field = sql.case(
                            [(precision_field == 1, sql.extract(self.date_part, orm_field))],
                            else_=None
                        )
                    elif self.date_part == "Month":
                        # return month only if precision is 1 (full date) or 2 (month precision)
                        orm_field = sql.case(
                            [(precision_field.in_([1, 2]), sql.extract(self.date_part, orm_field))],
                            else_=None
                        )
                    else:
                        # always return year as it's valid for all precision levels
                        orm_field = sql.extract(self.date_part, orm_field)
                else:
                    orm_field = sql.extract(self.date_part, orm_field)

        return query, orm_field, field, table

def parse_dates(date_str):

        """
        Parse a date string in strict YYYY-MM-DD format to a datetime object.
        Example: parse_dates('2025-08-21') -> datetime(2025, 8, 21, 0, 0)
        """
        try:
                return datetime.strptime(date_str.strip(), "%Y-%m-%d")
        except (ValueError, AttributeError):
                return None

def apply_special_filter_cases(orm_field, field, table, value, op, op_num, uiformatter, collection=None, user=None):
    parent_inheritance_pref = get_parent_cat_num_inheritance_setting(collection, user)
    cog_inheritance_pref = get_cat_num_inheritance_setting(collection, user)

    if parent_inheritance_pref: 
        op, orm_field, value = parent_inheritance_filter_cases(orm_field, field, table, value, op, op_num, uiformatter, collection, user)

    if cog_inheritance_pref: 
        op, orm_field, value = cog_inheritance_filter_cases(orm_field, field, table, value, op, op_num, uiformatter, collection, user)

    # Special handling for timestamp fields since the Query Builder provides a plain date string (YYYY-MM-DD) instead of a full datetime.

    try:
        is_timestamp_field = field is not None and field.is_temporal()
    except Exception:
        is_timestamp_field = False

    # Skip this block unless it's a timestamp field, a supported operator,
    # and the provided value is a string.
    supported_operations = {
        QueryfieldOperation.EQUALS.value,
        QueryfieldOperation.GREATER_THAN.value,
        QueryfieldOperation.LESS_THAN_OR_EQUALS.value,
        QueryfieldOperation.BETWEEN.value
    }
    if not (op_num in supported_operations and is_timestamp_field and isinstance(value, str)):
        return op, orm_field, value

    v = value.strip()

    # Operators that use a single date value: Equal, GreaterThan, LessThanOrEqual
    single_date_operators = {
        QueryfieldOperation.EQUALS.value,
        QueryfieldOperation.GREATER_THAN.value,
        QueryfieldOperation.LESS_THAN_OR_EQUALS.value
    }
    if op_num in single_date_operators:
        # Parse the date once and quit if it's not a strict YYYY-MM-DD
        start_date = parse_dates(v)
        if not start_date:
            return op, orm_field, value

        if op_num == QueryfieldOperation.EQUALS.value:
            # Equal: rewrite to a half-open range that covers the full day.
            # This is equivalent to: date >= 'YYYY-MM-DD 00:00:00' AND
            # date <  'YYYY-MM-DD 00:00:00' + 1 day
            end_date = start_date + timedelta(days=1)
            op = lambda f, _ignored: (f >= sql.literal(start_date.isoformat())) & (f < sql.literal(end_date.isoformat()))
        else:
            # For comparison operators we shift the comparison to the next
            # day and reuse existing simple ops:
            #   > 2025-08-21  -> >= 2025-08-22
            #   <= 2025-08-21 -> <  2025-08-22
            next_day = start_date + timedelta(days=1)
            value = next_day.strftime("%Y-%m-%d")
            resolved_op_num = (
                QueryfieldOperation.GREATER_THAN_OR_EQUALS.value
                if op_num == QueryfieldOperation.GREATER_THAN
                else QueryfieldOperation.LESS_THAN.value
            )
            op = QueryOps(uiformatter).by_op_num(resolved_op_num)

    else:  # Between operator (op_num == 9)
        # Expect two comma-separated dates: "YYYY-MM-DD, YYYY-MM-DD".
        # This expands the upper bound to the start of the next day so the
        # BETWEEN includes the entirety of the final day.
        parts = [p.strip() for p in v.split(',')]
        if len(parts) != 2:
            return op, orm_field, value
        start_date = parse_dates(parts[0])
        end_date = parse_dates(parts[1])
        if not (start_date and end_date):
            return op, orm_field, value
        end_of_end_day = end_date + timedelta(days=1)
        op = lambda f, _ignored: (f >= sql.literal(start_date.isoformat())) & (f < sql.literal(end_of_end_day.isoformat()))

    return op, orm_field, value

def cog_inheritance_filter_cases(orm_field, field, table, value, op, op_num, uiformatter, collection=None, user=None):
    if (
        table.name == "CollectionObject"
        and field.name == "catalogNumber"
        and op_num == 1
    ):
        sibling_ids = cog_primary_co_sibling_ids(value, collection)
        if sibling_ids:
            # Modify the query to filter operation and values for sibling collection objects
            value = ','.join(sibling_ids)
            orm_field = getattr(sq_CollectionObject, 'collectionObjectId')
            op = QueryOps(uiformatter).by_op_num(10)

    return op, orm_field, value

def cog_primary_co_sibling_ids(cat_num, collection):
    # Keep every explicit match, including COs that are not a group's primary.
    matching_co_ids = list(Collectionobject.objects.filter(
        catalognumber=cat_num, collection=collection
    ).values_list('id', flat=True))
    if not matching_co_ids:
        return []

    primary_group_ids = Collectionobjectgroupjoin.objects.filter(
        childco_id__in=matching_co_ids, isprimary=True
    ).values_list('parentcog_id', flat=True)

    sibling_co_ids = Collectionobjectgroupjoin.objects.filter(
        parentcog_id__in=primary_group_ids, childco__isnull=False
    ).values_list('childco_id', flat=True)

    # Explicit sibling numbers override inheritance.
    target_sibling_co_ids = Collectionobject.objects.filter(
        id__in=sibling_co_ids, catalognumber=None, collection=collection
    ).values_list('id', flat=True)

    return [str(i) for i in set(matching_co_ids).union(target_sibling_co_ids)]

def parent_inheritance_filter_cases(orm_field, field, table, value, op, op_num, uiformatter, collection=None, user=None):
    if (
        table.name == "Component"
        and field.name == "catalogNumber"
        and op_num == 1
    ):
        components_ids = co_components_ids(value, collection)
        if components_ids:
            # Modify the query to filter operation and values for component
            value = ','.join(components_ids)
            orm_field = getattr(sq_Component, 'componentId')
            op = QueryOps(uiformatter).by_op_num(10)

    return op, orm_field, value

def co_components_ids(cat_num, collection):
    # Match explicit numbers and blank Components of every matching parent.
    component_ids = Component.objects.filter(
        collectionobject__collection=collection
    ).filter(
        Q(catalognumber=cat_num)
        | Q(catalognumber=None, collectionobject__catalognumber=cat_num)
    ).values_list('id', flat=True)
    return [str(i) for i in component_ids]
