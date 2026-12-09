from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from sqlalchemy import orm, select, and_, literal, union_all, case, true

from . import models
from specifyweb.specify.datamodel import datamodel, is_tree_table
from specifyweb.specify.models_utils.load_datamodel import Table, Relationship
from specifyweb.backend.stored_queries.utils import QueryfieldOperation

Rank = tuple[object, Table, tuple[int, ...]]

if TYPE_CHECKING:
    from specifyweb.backend.stored_queries.query_construct_model import QueryConstruct
    from specifyweb.backend.stored_queries.queryfield import QueryField

RANK_KEY_DELIMITER = "~>"

class TreeRankQuery(Relationship):
    # FUTURE: used to remember what the previous value was. Useless after 6 retires
    original_field: str
    # This is used to query a particular treedef. If this is none, all treedefs are searched, otherwise a specific treedef is searched.
    treedef_id: int | None
    # Yeah this can be inferred from treedef_id but doing it this way avoids a database lookup because we already fetch it once.
    treedef_name: str | None

    def __hash__(self):
        return hash((TreeRankQuery, self.relatedModelName, self.name))

    def __eq__(self, value):
        return (
            isinstance(value, TreeRankQuery)
            and value.name == self.name
            and value.relatedModelName == self.relatedModelName
        )

    @staticmethod
    def create(name, table_name, treedef_id=None, treedef_name=None):
        obj = TreeRankQuery(
            name=name,
            relatedModelName=table_name,
            type="many-to-one",
            column=datamodel.get_table_strict(table_name).idFieldName,
        )
        obj.treedef_id = treedef_id
        obj.treedef_name = treedef_name
        return obj

    def get_workbench_name(self):
        # Treedef id included to make it easier to pass it to batch edit
        return f"{self.treedef_name}{RANK_KEY_DELIMITER}{self.name}{RANK_KEY_DELIMITER}{self.treedef_id}"

# BUG: If there are multiple tree relationships mapped in the same
# QueryField(Spec), Specify will only every see and stop at the first
# relationship
def rank_path(spec):
    """
    For each relationship in the QueryFieldSpec's join path, stop at the first
    TreeRankQuery (Tree Rank) in the join path and return the path leading up
    to the rank, the rank, and the path after the rank
    """
    for index, part in enumerate(spec.join_path):
        if (
            isinstance(part, TreeRankQuery)
            and is_tree_table(datamodel.get_table_strict(part.relatedModelName))
        ):
            return spec.join_path[:index], part, spec.join_path[index + 1:]
    return None

def ancestor_mapping(seeds, table):
    model = getattr(models, table.name)
    node = orm.aliased(model)
    definition_name = table.name + "TreeDefID"
    rank_column_name = table.name + "TreeDefItemID"
    rank_column = getattr(node, rank_column_name)
    definition_column = getattr(node, definition_name)
    mapping = (
        select(
            node._id.label("seed_id"),
            node._id.label("ancestor_id"),
            node.ParentID.label("parent_id"),
            rank_column.label("item_id"),
            definition_column.label("definition_id"),
        ).select_from(seeds)
        .join(node, node._id == seeds.c.node_id)
        .cte(recursive=True)
    )
    parent = orm.aliased(model)
    parent_rank_column = getattr(parent, rank_column_name)
    parent_definition_column = getattr(parent, definition_name)
    # UNION terminates even if a damaged tree contains a parent cycle.
    return mapping.union(
        select(
            mapping.c.seed_id,
            parent._id,
            parent.ParentID,
            parent_rank_column,
            parent_definition_column
        ).select_from(mapping)
        .join(
            parent, parent._id == mapping.c.parent_id,
        ).where(
            parent_definition_column == mapping.c.definition_id
        )
    )


def ancestor_id(mapping, node_id, item_ids, definition_id, distinct=False):
    ancestors = mapping.alias()
    selected = select(ancestors.c.ancestor_id)
    if distinct:
        selected = selected.distinct()
    return selected.where(
        ancestors.c.seed_id == node_id,
        ancestors.c.item_id.in_(item_ids),
        ancestors.c.definition_id == definition_id,
    ).correlate_except(ancestors).scalar_subquery()


@dataclass
class TreeRanks:
    mappings: dict = field(default_factory=dict)
    mapped_nodes: set = field(default_factory=set)

    def join(self, query, node, ancestor, table, item_ids):
        key = table if node in self.mapped_nodes else (table, node)
        if key not in self.mappings:
            seeds = query.query.with_only_columns(node._id.label("node_id")).distinct().subquery()
            self.mappings[key] = ancestor_mapping(seeds, table)
        mapping = self.mappings[key]
        definition = table.name + "TreeDefID"
        return query.outerjoin(ancestor, and_(
            ancestor._id == ancestor_id(
                mapping, node._id, item_ids, getattr(node, definition)),
            getattr(ancestor, definition) == getattr(node, definition),
        ))


def prepare_tree_ranks(
        query: QueryConstruct,
        query_fields: list[QueryField]
    ):
    """Seed ancestors from ordinary filters, before adding any rank predicates."""
    ranks = TreeRanks()
    tree_fields = [f for f in query_fields if rank_path(f.fieldspec) is not None]

    nodes_by_table = {}
    for query_field in tree_fields:
        spec = query_field.fieldspec
        path, _, _ = rank_path(spec)
        query, node, table, _ = query.build_join(
            spec.root_table,
            spec.root_sql_table,
            path
        )
        nodes_by_table.setdefault(table, set()).add(node)
    for table, nodes in nodes_by_table.items():
        nodes = list(nodes)
        # Unpivot relationship IDs without repeating the candidate query.
        slots = union_all(*[
            select(
                literal(i)
                .label("slot")
            ) for i in range(len(nodes))
        ]).subquery()

        candidate = query.query.with_only_columns(*[
            node._id.label(f"node_{i}")
            for i, node in enumerate(nodes)
        ]).subquery()
        seeds = select(case([
            (slots.c.slot == i, candidate.c[f"node_{i}"])
            for i in range(len(nodes))
        ]).label("node_id")).select_from(candidate.join(slots, true())).distinct().subquery()
        ranks.mappings[table] = ancestor_mapping(seeds, table)
        ranks.mapped_nodes.update(nodes)
    # At the moment this is only needed for _handle_tree_relationship in the
    # QueryConstruct class, specifically when adding tree relationships to
    # non-tree base table queries
    query.join_cache["tree_ranks"] = ranks
    return query
