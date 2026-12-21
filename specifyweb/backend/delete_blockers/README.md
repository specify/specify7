# Delete Blockers internals

Delete Blockers previews references that prevent a resource from being deleted.
It does **not** delete records, change foreign keys, or replace the deletion
rules enforced by Django's `Collector` and the resource-deletion API.

## Blocking references versus cascade edges

For a foreign key `B.a -> A`, deleting an `A` is governed by the `on_delete`
handler on `B.a.remote_field`:

| Handler | Preview behavior |
| --- | --- |
| `PROTECT` or `protect_with_blockers` | Report matching `B` records as direct blockers. |
| `CASCADE` | Return matching `B` records as deferred candidates; their references may block the cascade. |
| Other handlers, including `SET_NULL` | Omit the relationship from automatic discovery. |

`protect_with_blockers` normally delegates to Django's `PROTECT`. The legacy
preview adds a `delete_blockers` attribute to its collector, allowing the handler
to record references instead of raising. The paginated preview recognizes the
handler by identity and queries references without invoking it.

A many-to-many relationship is different. For `A <-> B` through `T`, deleting
`A` consults the **`T -> A` foreign key**, not `T -> B`. `CASCADE` on `T -> A`
deletes matching links in `T`; it does **not** delete `B`. Therefore:

- Cascading links are neither direct blockers nor deferred endpoint candidates.
- Protected links block deletion. The preview represents them using the linked
  `B` IDs, because through models are not Specify datamodel/API resources.
- The policy must be resolved independently for each endpoint; a through
  table's two foreign keys need not have the same handler.

For example, `Specifyuser_spprincipal.specifyuser` cascades when a user is
deleted. Membership links disappear, but the Manager `Spprincipal`, other
members, and group resources survive. Traversing that group as a deferred
candidate would incorrectly import blockers belonging to surviving records.
Likewise, deleting a principal must not cascade through its membership links
into the users. Protected export-schema/mapping links still block either end.

## Django relationship adapters: `field.py`

`valid_blocker_field` selects relationships discovered on the resource being
deleted. Ordinary forward foreign keys are excluded: deleting `B` does not
delete the `A` that `B.a` references. Reverse relations, including hidden
relations created by `related_name='+'`, describe incoming references.
`blocker_relationships_for_obj` consequently calls
`_meta.get_fields(include_hidden=True)`.

Through models without `specify_model` are excluded from this discovery and
represented through their many-to-many fields instead. Cascading many-to-many
relationships are excluded entirely; only protected ones represent blockers.

`ensure_remote` normalizes a `ForeignKey` or `ForeignObjectRel` to the metadata
carrying `on_delete`. The policy helpers compare handler identity, not names.
Other custom handlers are not automatically classified as PROTECT or CASCADE.

`django_field_to_blocker_field` constructs one of three adapters:

- `ForeignKeyBlockerField`: accepts the referencing model's concrete FK
  (`B.a`), queries `B.objects.filter(a=obj.pk)`.
- `RemoteBlockerField`: accepts the reverse relation on `A`, unwraps `.field`
  to `B.a`, and uses the same query and names as the concrete-FK adapter.
- `ManyToManyBlockerField`: accepts the relationship on the deletion target,
  uses `.related_model` as the returned endpoint model, and filters using the
  opposite relationship's name. Its queryset is empty for cascading links,
  including explicit filters, to prevent traversal into surviving endpoints.

`many_to_many_foreignkey` resolves the through FK pointing at the deletion
target. For a concrete `ManyToManyField` on `A`, it uses `m2m_field_name()`.
For its reverse `ManyToManyRel` on `B`, it uses the concrete field's
`m2m_reverse_field_name()`. `.through` supplies the through model; its
`_meta.get_field()` supplies the actual FK, rather than a descriptor on the
model class. An unexpected non-FK raises `TypeError`.

### Adapter attributes and query contract

The `DeleteBlockerField` protocol makes the adapters interchangeable:

| Attribute | Meaning |
| --- | --- |
| `model` | Django model whose records the queryset returns. |
| `field` | Query relationship on that model: a concrete FK, or the opposite many-to-many relation. |
| `db_table_name` | `model._meta.db_table`; used for specialized paginator selection. |
| `django_field_name` | ORM relationship name used to construct lookup paths. |
| `cascades` | Whether the relevant FK uses Django `CASCADE`; not a claim that many-to-many endpoints are deleted. |
| `table_name`, `field_name` | Lowercase Specify datamodel names used by API clients. |

`get_queryset(obj)` returns references to the supplied deletion target.
`get_queryset_filters(obj)` supplies the base ORM lookup dictionary for
specialized paginators. For cascading many-to-many links, callers must use the
empty queryset rather than interpret the lookup dictionary as cascade targets.

`_get_table_and_field_name` maps ORM/table names to Specify names where possible
and otherwise keeps lowercase Django names. Hidden many-to-many relationships
can consequently retain autogenerated names when no datamodel name matches.

## Filters and response assembly: `filter.py`

`DeleteBlockerFilter` wraps one `ReferencePaginator`. Its `obj`, `table_name`,
and `field_name` properties delegate to that paginator.

Automatic discovery passes relationships on the deletion target to the adapter
factory. In contrast, an explicit API filter names the **referencing** table
and relationship (the same names returned in a page). `from_json` resolves
that model and field; for many-to-many relationships it switches to
`.remote_field` before constructing the adapter. Otherwise, the adapter would
query the wrong endpoint and interpret the target's ID in the wrong table.

`default_filters` creates filters for protected references first, followed by
cascade edges. Count-only discovery skips cascades. `DeleteBlockerFilters`
stores the target in `obj` and the selected filters in `filters`; `None` means
automatic discovery, while an explicitly empty list selects no relationships.

`fetch()` partitions nonempty pages into direct `blocked` and cascade
`deferred` lists. `count()` aggregates only nonempty direct-blocker counts.
`merge_delete_blocker_counts` ignores absent/zero counts and sums positive
counts. Totals count relationship references, not unique records: one record
referencing the target through two protected fields can be counted twice.
Counts do not recursively include blockers of deferred records.

## Pagination: `paginate.py`

`ReferencePaginator` stores `obj`, `blocker_field`, `limit`, `anchor_id`, and
`backwards`. Its table/field properties delegate to the adapter.
`_get_base_queryset()` selects references; `count()` counts the full base
queryset without applying the anchor or page limit.

`_get_page_queryset()` uses exclusive primary-key cursors: `pk > anchor` in
ascending order, or `pk < anchor` in descending order. No anchor starts at the
appropriate end. `limit=0` disables slicing. `fetch_page()` evaluates only
primary-key values. A page is marked complete when its size is less than the
limit (or the limit is zero); a full final page may require an empty follow-up
request to establish completion.

`resolve_reference_paginator` chooses specialized implementations only when
their assumptions hold, otherwise using `ReferencePaginator`:

- `TreeTableReferencePaginator` uses the target node's inclusive
  `nodenumber..highestchildnodenumber` interval to include descendant references.
  It requires valid numbering, indexed node numbers, and a cascading parent
  FK. It suppresses parent-edge pages because descendant references have
  already been flattened. Its queries assume node numbers do not overlap
  across definitions of the same tree table.
- `TreeNodeToDefinitionPaginator` and `TreeRankToDefinitionPaginator` add
  `parent__isnull=True` to cascading definition references, exposing roots
  rather than every descendant. Resolution requires valid numbering and the
  appropriate `definition`/`treedef` relationship.
- `SpLocaleContainerToDisciplinePaginator` replaces the cascading
  locale-container edge with the known terminal protected
  `Spexportschemaitem.splocalecontaineritem` reference, querying through
  `splocalecontaineritem__container__discipline_id`. This optimization relies
  on that being the only blocking relationship in the locale-container chain;
  it is not a generic recursive cascade resolver.

## Tree-number validation and caching: `utils.py`

`node_numbers_valid_for_tree` uses Specify's SQLAlchemy tree models to check
for missing/reversed node bounds and children outside their parent's bounds.
The two queries are combined with `union_all(...).limit(1)`; any result marks
the numbering invalid. This is a numbering check, not a complete structural
tree-integrity check or a repair operation.

Redis caches the Boolean under
`<tree_name>:<definition_id>:nodenumbers:valid`, encoding true as `"1"` and false
as `"0"`. A missing entry triggers validation. Default TTLs are 900 seconds
for valid trees and 600 seconds for invalid ones; the setter accepts an
explicit override. The cache limits validation cost and InnoDB buffer-pool
pressure. It is not automatically invalidated by tree renumbering.

## Request validation and HTTP views

`validators.py` defines request/cleaned `TypedDict` shapes and
`DeleteBlockerRequestForm`. The default page limit is 40. Optional filters
contain `table`, `field`, `anchor`, `limit`, and `backwards`; the form checks
their structure and value types and fills defaults. Model/field lookup occurs
later in `from_json`, not in the form. Duplicate table/field filters execute
independently. The form currently does not enforce nonnegative limits.

`urls.py` exposes these paths under `/delete_blockers/`:

- `delete_blockers/<model>/<id>/`: GET query parameters or POST JSON, returning
  `{"results": [...direct pages...], "next": [...cascade pages...]}`.
- `count/<model>/<id>/`: returns `{"results": [...counts...], "total_count": n}`
  for direct protected references.
- `old_delete_blockers/<model>/<id>/`: legacy, unpaginated collector preview.

Page objects contain `table`, `field`, `ids`, `limit`, `complete`, `anchor`,
and `backwards`. Count objects contain `table`, `field`, and `count`.
The paginated view returns HTTP 400 with form errors for invalid request
structure, and uses the existing object lookup for missing resources.

The frontend follows `next` as **deletion cascade edges**, recursively fetching
blockers for those resources. These are not cursors for the next page of a
direct blocker list. Direct-reference pagination replays table/field filters
with updated anchors. This distinction is why returning a shared group in
`next` incorrectly pulls its users and resources into the deletion preview.

The legacy view uses Django's routed write database and `Collector`.
`_collect_delete_blockers` accumulates protected references;
`_serialize_delete_blocker` normalizes protected through rows into Specify
endpoint IDs where possible. `_normalize_many_to_many_blocker` requires two
through FKs and a matching datamodel relationship; otherwise serialization
keeps its legacy representation. `flatten` collapses nested result lists.
For disciplines, the legacy view first checks guard blockers, then prepares
the discipline inside a transaction that is explicitly rolled back.
The paginated path does not run that preparation; do not assume it implements
every custom deletion-handler behavior of the legacy collector.

## Regression tests

`tests/test_filter.py` covers blocked/deferred partitioning, direct counts,
Manager membership, survival of shared records after actual user deletion,
and protected many-to-many filters in both directions.
`tests/test_paginate.py` exercises cursors, ordering, limits, and tree
optimizations. Legacy collector coverage lives in
`../../specify/tests/test_delete_blockers.py`.

Run backend tests in the running Specify Docker application container using
its virtual environment, following the repository's backend-test instructions.
