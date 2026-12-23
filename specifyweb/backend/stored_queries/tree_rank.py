from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from sqlalchemy import orm, select, and_, literal, union_all, case, true

from . import models
from specifyweb.specify.datamodel import datamodel, is_tree_table
from specifyweb.specify.models_utils.load_datamodel import Relationship

if TYPE_CHECKING:
    from specifyweb.backend.stored_queries.query_construct_model import QueryConstruct
    from specifyweb.backend.stored_queries.queryfield import QueryField

RANK_KEY_DELIMITER = "~>"

class TreeRankQuery(Relationship):
    """
    A TreeRankQuery is used in a QueryFieldSpec's join path to represent a
    mapping to some specific rank of a given tree.
    For example, the field paths of `Determination -> Taxon -> Species`,
    `Locality -> Geography -> Country` should be constructed as TreeRankQuerys,
    and they represent the Species rank on the Taxon tree and Country rank on
    the Geography tree respectively.
    With specific rank information, the QueryField will search on and return
    information about the given rank for the node if applicable with respect to
    the actual rank of the direct relationship to the tree.
    This allows for queries that return information and filter on the ancestors
    of the nodes with direct relationships.
    e.g., `Determination -> Taxon -> Kingdom` will return information about the
    node at the Kingdom rank for the given determination.

    When creating a TreeRankQuery, avoid creating instances directly and instead prefer the "create" class method.
    """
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
    def create(rank_name, table_name, treedef_id=None, treedef_name=None):
        obj = TreeRankQuery(
            name=rank_name,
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
# QueryField(Spec), Specify will only ever see and stop at the first tree
# relationship
def rank_path(spec):
    """
    For each relationship in the QueryFieldSpec's join path, stop at the first
    TreeRankQuery (Tree Rank) in the join path and return the path leading up
    to the rank, the rank, and the path after the rank.
    Note that this only considers specific ranks and does not consider the
    direct relationship to the tree, i.e., the "special" rank (any rank).
    """
    for index, part in enumerate(spec.join_path):
        if (
            isinstance(part, TreeRankQuery)
            and is_tree_table(datamodel.get_table_strict(part.relatedModelName))
        ):
            return spec.join_path[:index], part, spec.join_path[index + 1:]
    return None

def ancestor_mapping(seeds, table):
    """
    This function handles constructing the CTE which flattens the hierarchical structure of the tree given some nodes within the tree.
    Specifically, the CTE takes some node IDs and traverses up the tree, building a temporary table that can be queried in later CTEs and selects to retrieve information for any rank.

    The "seeds" parameter is any SQLAlchemy Select construct that contains a
    column labeled as "node_id". The values for "node_id" should be the IDs for
    tree nodes that will act as the "base" or "seeds":
    i.e., the nodes for which the tree traversal will start.
    """
    model = getattr(models, table.name)
    node = orm.aliased(model)
    definition_name = table.name + "TreeDefID"
    rank_column_name = table.name + "TreeDefItemID"
    rank_column = getattr(node, rank_column_name)
    definition_column = getattr(node, definition_name)
    # To construct the anchor/root/base part of the CTE, we'll start with some information from the IDs provided to us by the "seeds" Select construct.
    mapping = (
        select(
            # seed_id remains static through the tree traversal and represents
            # the initial ID of the node from which the traversal started
            node._id.label("seed_id"),
            # ancestor_id is the ID of the "current" node in the tree traversal
            # process. The below columns are relative to ancestor_id (and give
            # information about its parent, rank, and definition)
            node._id.label("ancestor_id"),
            # The parent of the current node/ancestor_id
            node.ParentID.label("parent_id"),
            # The rank ID (TreeDefItemID) of the current node/ancestor_id
            rank_column.label("item_id"),
            # The definition ID (TreeDefID) of the current node/ancestor_id
            definition_column.label("definition_id"),
        ).select_from(seeds)
        .join(node, node._id == seeds.c.node_id)
        .cte(recursive=True)
    )
    parent = orm.aliased(model)
    parent_rank_column = getattr(parent, rank_column_name)
    parent_definition_column = getattr(parent, definition_name)
    # The recursive part of the CTE. This is where the tree traversal takes
    # place.
    return mapping.union(
        select(
            # seed_id
            mapping.c.seed_id,
            # ancestor_id
            parent._id,
            # parent_id
            parent.ParentID,
            # item_id
            parent_rank_column,
            # definition_id
            parent_definition_column
        ).select_from(mapping)
        .join(
            parent, parent._id == mapping.c.parent_id,
        ).where(
            # This shouldn't happen often, but this is here to stop traversal
            # at nodes whose parents cross into different trees
            parent_definition_column == mapping.c.definition_id
        )
    )


def ancestor_id(mapping, node_id, item_ids, definition_id):
    """
    This is a helper function for joining the main query to the CTE generated
    from prepare_tree_ranks.
    The mapping parameter should have the same structure as the CTE from the ancestor_mapping helper function.
    That is, it should have the columns:
        - seed_id
        - item_id
        - definition_id

    The generated SQL looks something like the following:
    ```sql
    SELECT anon_1.ancestor_id
    FROM traversal_cte AS anon_1
    WHERE anon_1.seed_id = <anyrank_id>.NodeID
        AND anon_1.item_id IN (<Rank1>, <Rank2>, ...)
        AND anon_1.definition_1 = <anyrank_id>.TreeDefID
    ```

    Because the SELECT construct is a scalar subquery (returns a single row),
    it is effective (and intended) for use as a derived table join.
    e.g.:
    ```
    JOIN tree AS tree_x ON tree_x.NodeID = ancestor_id(...)
    ```
    """
    ancestors = mapping.alias()
    selected = select(ancestors.c.ancestor_id)
    return selected.where(
        ancestors.c.seed_id == node_id,
        ancestors.c.item_id.in_(item_ids),
        ancestors.c.definition_id == definition_id,
    ).correlate_except(ancestors).scalar_subquery()


@dataclass
class TreeRanks:
    mappings: dict = field(default_factory=dict)

    def join(self, query, node, ancestor, table, item_ids):
        """
        This function handles joining the "main" query to the TreeRanks CTE
        (which flattened the tree structure so rank information can be
        retrieved).
        Example:
        ```sql
        WITH RECURSIVE anon_3(
        -- CTE constructed from prepare_tree_ranks
        )
        SELECT FROM table
        LEFT OUTER JOIN tree AS direct_relationship ON table.TreeID = direct_relationship.NodeID
        -- THIS FUNCTION CREATES THE BELOW OUTER JOIN
        LEFT OUTER JOIN tree AS tree_1 ON tree_1.NodeID = (
            SELECT anon_2.ancestor_id FROM anon_3 AS anon_2
            WHERE anon_2.seed_id = direct_relationship.NodeID
            AND anon_3.rank_id IN (1, 2)
            AND anon_2.definition_id = direct_relationship.NodeID
        )
        ```
        """
        if table not in self.mappings:
            raise ValueError("Attempting to join TreeRanks without mappings configured. Did you forget to call prepare_tree_ranks?")

        mapping = self.mappings[table]
        definition_column_name = table.name + "TreeDefID"
        definition_column = getattr(node, definition_column_name)
        ancestor_definition_column = getattr(ancestor, definition_column_name)
        return query.outerjoin(
            ancestor,
            and_(
                ancestor._id == ancestor_id(
                    mapping,
                    node._id,
                    item_ids,
                    definition_column
                ),
                ancestor_definition_column == definition_column,
        ))


def prepare_tree_ranks(
        query: QueryConstruct,
        query_fields: list[QueryField]
    ):
    """Seed ancestors from ordinary filters, before adding any rank predicates."""
    ranks = TreeRanks()
    tree_fields = [f for f in query_fields if rank_path(f.fieldspec) is not None]

    # nodes_by_table is a dict that maps Specify Datamodel Table objects to sets of nodes which represent relationships to trees.
    # In a CO query that has mappings to Determinations -> Taxon, Determinations -> PreferredTaxon, and Locality -> Geography, the shape will look something like:
    # {
    #  Taxon_Table : {determination_taxon, determination_preferred_taxon},
    #  Geography_Table: {locality_geography}
    # }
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

        # For each relationship to the tree in the query, we're interested in
        # the ID of the node through that relationship (e.g., the TaxonID for a
        # determination's taxon and/or preferred taxon, the GeographyID for the
        # locality, StorageID for prepation, etc.)
        candidate = query.query.with_only_columns(*[
            node._id.label(f"node_{i}")
            for i, node in enumerate(nodes)
        ]).subquery()

        # If there are multiple relationships to the same tree in the query,
        # we need to unpivot the tree IDs to a single column. This slot
        # mechanism will be used to accomplish the unpivoting/merging to a
        # single column.
        slots = union_all(*[
            select(
                literal(i)
                .label("slot")
            ) for i in range(len(nodes))
        ]).subquery()

        # Now we join the slots with the IDs to the direct tree relationships.
        # The result will be a select statement that in a single column returns
        # the IDs to the nodes in the tree for each relationship in the query.
        # For a query that contains both Taxon and PreferredTaxon from
        # Determinations, the resulting statement will look something like the
        # following:
        """
        SELECT DISTINCT CASE
                WHEN (anon_5.slot = 0) THEN anon_6.node_0
                WHEN (anon_5.slot = 1) THEN anon_6.node_1
            END AS node_id
        FROM (
                SELECT det_taxon.`TaxonID` AS node_0,
                    det_preferred.`TaxonID` AS node_1
                FROM collectionobject
                    -- this will have the JOINs to the relationships and all
                    -- non-specific-rank-filters
                    ...
            ) AS anon_6
            INNER JOIN (
                SELECT 0 AS slot
                UNION ALL
                SELECT 1 AS slot
            ) AS anon_5 ON true = 1
        """
        seeds = select(case([
            (slots.c.slot == i, candidate.c[f"node_{i}"])
            for i in range(len(nodes))
        ]).label("node_id")).select_from(candidate.join(slots, true())).distinct().subquery()
        # Now we build the CTE that takes the tree node IDs from direct
        # relationships and traverses up the tree, building a table of the tree
        # structure so that the ranks can be queried and filtered on
        # (see TreeRanks.join)
        ranks.mappings[table] = ancestor_mapping(seeds, table)
    # At the moment adding the ranks to the join cache is only needed for
    # _handle_tree_relationship in the QueryConstruct class, specifically when
    # adding tree relationships to non-tree base table queries
    query.join_cache["tree_ranks"] = ranks
    return query
