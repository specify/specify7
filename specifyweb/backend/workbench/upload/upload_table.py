from decimal import Decimal
import logging
from typing import Any, NamedTuple, Literal, Union, Callable

from django.db import transaction, IntegrityError

from specifyweb.backend.businessrules.exceptions import BusinessRuleException
from specifyweb.specify import models
from specifyweb.specify.api.filter_by_col import filter_by_collection
from specifyweb.specify.models_utils.model_extras import ModelWithTable
from specifyweb.specify.utils.func import Func
from specifyweb.specify.utils.field_change_info import FieldChangeInfo
from specifyweb.specify.utils.autonumbering import AutonumberingLockDispatcher
from specifyweb.backend.workbench.upload.clone import clone_record
from specifyweb.backend.workbench.upload.predicates import (
    ContetRef,
    DjangoPredicates,
    SkippablePredicate,
    ToRemove,
    resolve_reference_attributes,
    safe_fetch,
)
from specifyweb.specify.models_utils.lock_tables import LockDispatcher
from specifyweb.backend.workbench.upload.scope_context import ScopeContext
from .column_options import ColumnOptions, ExtendedColumnOptions
from .parsing import parse_many, ParseResult, WorkBenchParseFailure

from .upload_result import (
    CreatedLink,
    Deleted,
    MatchedAndChanged,
    NoChange,
    Updated,
    UploadResult,
    Uploaded,
    NoMatch,
    Matched,
    MatchedMultiple,
    NullRecord,
    FailedBusinessRule,
    ReportInfo,
    PicklistAddition,
    ParseFailures,
    PropagatedFailure,
    to_failed_business_rule,
)
from .uploadable import (
    NULL_RECORD,
    Row,
    Uploadable,
    ScopedUploadable,
    BoundUploadable,
    Disambiguation,
    Auditor,
    BatchEditJson,
    BatchEditSelf,
)


logger = logging.getLogger(__name__)

# This doesn't cause race conditions, since the cache itself is local to a dataset.
# Even if you've another validation on the same thread, this won't cause an issue
REFERENCE_KEY = object()


class UploadTable(NamedTuple):
    name: str
    wbcols: dict[str, ColumnOptions]
    static: dict[str, Any]
    toOne: dict[str, Uploadable]
    toMany: dict[str, list[Uploadable]]

    overrideScope: dict[Literal["collection"], int | None] | None = None
    preserveIdentity: bool = False

    def apply_scoping(
        self,
        collection,
        context: ScopeContext | None = None,
        row=None,
        lock_dispatcher: Callable[[], AutonumberingLockDispatcher] | None = None
    ) -> "ScopedUploadTable":
        from .scoping import apply_scoping_to_uploadtable

        return apply_scoping_to_uploadtable(self, collection, context, row, lock_dispatcher=lock_dispatcher)

    def get_cols(self) -> set[str]:
        return (
            {cd.column for cd in self.wbcols.values()}
            | {col for u in self.toOne.values() for col in u.get_cols()}
            | {
                col for rs in self.toMany.values() for r in rs for col in r.get_cols()
            }
        )

    def _to_json(self) -> dict:
        result: dict[str, Any] = dict(
            wbcols={k: v.to_json() for k, v in self.wbcols.items()}, static=self.static
        )
        if self.preserveIdentity:
            result["preserveIdentity"] = True
        result["toOne"] = {
            key: uploadable.to_json() for key, uploadable in self.toOne.items()
        }
        result["toMany"] = {
            # legacy behaviour, don't know a better way without migrations
            key: [to_many.to_json()["uploadTable"] for to_many in to_manys]
            for key, to_manys in self.toMany.items()
        }
        return result

    def to_json(self) -> dict:
        return {"uploadTable": self._to_json()}

    def unparse(self) -> dict:
        return {"baseTableName": self.name, "uploadable": self.to_json()}


def static_adjustments(
    table: str, wbcols: dict[str, ExtendedColumnOptions], static: dict[str, Any]
) -> dict[str, Any]:
    if (
        table.lower() == "determination"
        and "iscurrent" not in wbcols
        and "iscurrent" not in static
    ):
        static = {"iscurrent": True, **static}
    return static


class ScopedUploadTable(NamedTuple):
    name: str
    wbcols: dict[str, ExtendedColumnOptions]
    static: dict[str, Any]
    toOne: dict[str, ScopedUploadable]
    toMany: dict[str, list["ScopedUploadable"]]  # type: ignore
    preserveIdentity: bool
    scopingAttrs: dict[str, int]
    disambiguation: int | None
    to_one_fields: dict[str, list[str]]  # TODO: Consider making this a payload..
    match_payload: BatchEditSelf | None
    strong_ignore: list[str]

    def disambiguate(self, disambiguation: Disambiguation) -> "ScopedUploadable":
        if disambiguation is None:
            return self

        return self._replace(
            disambiguation=disambiguation.disambiguate(),
            toOne={
                fieldname: uploadable.disambiguate(
                    disambiguation.disambiguate_to_one(fieldname)
                )
                for fieldname, uploadable in self.toOne.items()
            },
            toMany={
                fieldname: [
                    record.disambiguate(
                        disambiguation.disambiguate_to_many(fieldname, i)
                    )
                    for i, record in enumerate(records)
                ]
                for fieldname, records in self.toMany.items()
            },
        )

    def apply_batch_edit_pack(
        self, batch_edit_pack: BatchEditJson | None
    ) -> "ScopedUploadable":
        if batch_edit_pack is None:
            return self

        return self._replace(
            match_payload=batch_edit_pack["self"],
            toOne={
                fieldname: uploadable.apply_batch_edit_pack(
                    # The batch-edit pack is very compressed, and contains only necessary data.
                    # It may not have to-one. It may not have the necessary field too if it is redundant
                    Func.maybe(
                        batch_edit_pack.get("to_one", None),
                        lambda pack: pack.get(fieldname, None),
                    )
                )
                for fieldname, uploadable in self.toOne.items()
            },
            toMany={
                fieldname: [
                    record.apply_batch_edit_pack(
                        Func.maybe(
                            batch_edit_pack.get("to_many", None),
                            lambda pack: (
                                pack[fieldname][_id] if fieldname in pack else None
                            ),
                        )
                    )
                    for (_id, record) in enumerate(records)
                ]
                for fieldname, records in self.toMany.items()
            },
        )

    def get_treedefs(self) -> set:
        return {
            td for toOne in self.toOne.values() for td in toOne.get_treedefs()
        } | {
            td
            for toMany in self.toMany.values()
            for tmr in toMany
            for td in tmr.get_treedefs()
        }

    def bind(
        self,
        row: Row,
        uploadingAgentId: int,
        auditor: Auditor,
        cache: dict | None = None,
    ) -> Union["BoundUploadTable", ParseFailures]:

        current_id = (
            None if self.match_payload is None else self.match_payload.get("id")
        )

        if current_id == NULL_RECORD:
            parsedFields: list[ParseResult] = []
            parseFails: list[WorkBenchParseFailure] = []
            current_id = None
        else:
            parsedFields, parseFails = parse_many(self.name, self.wbcols, row)

        toOne: dict[str, BoundUploadable] = {}
        for fieldname, uploadable in self.toOne.items():
            result = uploadable.bind(row, uploadingAgentId, auditor, cache)
            if isinstance(result, ParseFailures):
                parseFails += result.failures
            else:
                toOne[fieldname] = result

        toMany: dict[str, list[BoundUploadable]] = {}
        for fieldname, records in self.toMany.items():
            boundRecords: list[BoundUploadable] = []
            for record in records:
                result_ = record.bind(row, uploadingAgentId, auditor, cache)
                if isinstance(result_, ParseFailures):
                    parseFails += result_.failures
                else:
                    boundRecords.append(result_)
            toMany[fieldname] = boundRecords

        if parseFails:
            return ParseFailures(parseFails)

        return BoundUploadTable(
            name=self.name,
            # Static adjustments should not happen for records selected for batch-edit. Handling it here makes things simple: it'll be even added for records
            # that we may potentially create.
            static=(
                static_adjustments(self.name, self.wbcols, self.static)
                if self.match_payload is None
                else self.static
            ),
            scopingAttrs=self.scopingAttrs,
            disambiguation=self.disambiguation,
            parsedFields=parsedFields,
            toOne=toOne,
            toMany=toMany,
            preserveIdentity=self.preserveIdentity,
            uploadingAgentId=uploadingAgentId,
            auditor=auditor,
            cache=cache,
            to_one_fields=self.to_one_fields,
            match_payload=self.match_payload,
            strong_ignore=self.strong_ignore,
        )


class OneToOneTable(UploadTable):
    def apply_scoping(
        self,
        collection,
        context: ScopeContext | None = None,
        row=None,
        lock_dispatcher: Callable[[], AutonumberingLockDispatcher] | None = None
    ) -> "ScopedOneToOneTable":
        s = super().apply_scoping(collection, context, row, lock_dispatcher=lock_dispatcher)
        return ScopedOneToOneTable(*s)

    def to_json(self) -> dict:
        return {"oneToOneTable": self._to_json()}


class ScopedOneToOneTable(ScopedUploadTable):
    def bind(
        self,
        row: Row,
        uploadingAgentId: int,
        auditor: Auditor,
        cache: dict | None = None,
    ) -> Union["BoundOneToOneTable", ParseFailures]:
        b = super().bind(row, uploadingAgentId, auditor, cache)
        return BoundOneToOneTable(*b) if isinstance(b, BoundUploadTable) else b


class MustMatchTable(UploadTable):
    def apply_scoping(
        self,
        collection,
        context: ScopeContext | None = None,
        row=None,
        lock_dispatcher: Callable[[], AutonumberingLockDispatcher] | None = None
    ) -> "ScopedMustMatchTable":
        s = super().apply_scoping(collection, context, row, lock_dispatcher=lock_dispatcher)
        return ScopedMustMatchTable(*s)

    def to_json(self) -> dict:
        return {"mustMatchTable": self._to_json()}


class ScopedMustMatchTable(ScopedUploadTable):
    def bind(
        self,
        row: Row,
        uploadingAgentId: int,
        auditor: Auditor,
        cache: dict | None = None,
    ) -> Union["BoundMustMatchTable", ParseFailures]:
        b = super().bind(row, uploadingAgentId, auditor, cache)
        return BoundMustMatchTable(*b) if isinstance(b, BoundUploadTable) else b


class BoundUploadTable(NamedTuple):
    name: str
    static: dict[str, Any]
    parsedFields: list[ParseResult]
    toOne: dict[str, BoundUploadable]
    toMany: dict[str, list[BoundUploadable]]
    preserveIdentity: bool
    scopingAttrs: dict[str, int]
    disambiguation: int | None
    uploadingAgentId: int | None
    auditor: Auditor
    cache: dict | None
    to_one_fields: dict[str, list[str]]
    match_payload: BatchEditSelf | None
    strong_ignore: list[
        str
    ]  # fields to stricly ignore for anything. unfortunately, depends needs parent-backref. See comment in "test_batch_edit_table.py/test_to_many_match_is_possible"

    @property
    def current_id(self):
        return None if self.match_payload is None else self.match_payload.get("id")

    @property
    def current_version(self):
        return (
            None
            if self.match_payload is None
            else self.match_payload.get("version", None)
        )

    def is_one_to_one(self) -> bool:
        return False

    def must_match(self) -> bool:
        return False

    def can_save(self) -> bool:
        return isinstance(self.current_id, int)

    @property
    def django_model(self) -> ModelWithTable:
        return getattr(models, self.name.capitalize())

    @property
    def _reference_cache_key(self):
        # Caching NEVER changes the logic of the uploads. Only makes things faster.
        current_id = self.current_id
        assert isinstance(
            current_id, int
        ), "Attempting to lookup a null record in cache!"
        return (REFERENCE_KEY, self.name, current_id)

    @property
    def _should_defer_match(self):
        return self.auditor.props.batch_edit_prefs['deferForMatch']

    def get_django_predicates(
        self,
        should_defer_match: bool,
        to_one_override: dict[str, UploadResult] = {},
        consider_dependents=False,
        is_origin=False,
        origin_is_editable=False
    ) -> DjangoPredicates:

        model = self.django_model

        if self.disambiguation is not None:
            if model.objects.filter(pk=self.disambiguation).exists():
                return DjangoPredicates(filters={"id": self.disambiguation})

        # here's why the line below matters: If some records were added during record epansion, we cannot _filter_ or _eclude_ on them.
        # Yes, this also means it will ONLY happen if there is a filter on that side. Something like CO (base) -> Cataloger -> Addresses.
        # If there's no filter on addresses, below line wouldn't matter (bc presense of no record actually means there is none). If there's a filter,
        # there could be a hidden record. This is because all we know is that we didnt "see" it, doesn't mean it's actually not there.
        # See unittest, which covers both branches of this.
        if self.current_id == NULL_RECORD:
            return SkippablePredicate()

        # This is always the first hit, for both the updates/deletes and uploads.
        record_ref = self._get_reference()
        attrs = (
            {}
            if (record_ref is None or should_defer_match)
            else self._resolve_reference_attributes(model, record_ref)
        )

        direct_filters = {
            fieldname: value
            for parsedField in self.parsedFields
            for fieldname, value in parsedField.filter_on.items()
        }

        to_ones = {
            key: (
                to_one_override[key].get_id()
                if key in to_one_override
                # For simplicity in typing, to-ones are also considered as a list
                else value.get_django_predicates(
                    should_defer_match=should_defer_match,
                    consider_dependents=consider_dependents,
                    is_origin=False,
                    origin_is_editable=origin_is_editable
                ).reduce_for_to_one()
            )
            for key, value in self.toOne.items()
        }

        to_many = {
            key: [
                value.get_django_predicates(
                    should_defer_match=should_defer_match,
                    consider_dependents=consider_dependents,
                    is_origin=False,
                    origin_is_editable=origin_is_editable
                ).reduce_for_to_many(value)
                for value in values
            ]
            for key, values in self.toMany.items()
            if not model._meta.get_field(key).many_to_many
        }

        combined_filters = DjangoPredicates(
            filters={**attrs, **direct_filters, **to_ones, **to_many}
        )

        can_reduce = is_origin or (origin_is_editable or not isinstance(self.current_id, int))
        if combined_filters.is_reducible() and can_reduce:
            # This is a very hot path, being called for every object on a row. We'd need to be very minimal in what we consider when considering dependents.
            # So, we:
            # 1. ^ all other attrs are null (otherwise, we won't delete this obj anyways, don't need to waste time looking at deps)
            # 2. only look at unmapped dependents, otherwise, it is redundant again.
            # 3. just make sure it is present
            if consider_dependents and record_ref is not None:
                current_rels = [*self.toOne.keys(), *self.toMany.keys()]
                for field in record_ref._meta.get_fields():
                    if field in current_rels or not (
                        field.is_relation
                        and self._relationship_is_dependent(field.name)
                    ):
                        continue
                    if field.many_to_one or field.one_to_one:
                        attname: str = field.attname  # type: ignore
                        hit = getattr(record_ref, attname) != None
                    else:
                        hit = getattr(record_ref, field.name).exists()
                    if hit:
                        # returning this makes this agnostic to implementation above, it really shouldn't be used for matching or anything
                        return DjangoPredicates(
                            filters={field.name: [SkippablePredicate()]}
                        )
            return DjangoPredicates()

        combined_filters = combined_filters._replace(
            filters={**combined_filters.filters, **self.scopingAttrs, **self.static}
        )

        return combined_filters

    def get_to_remove(self) -> ToRemove:
        return ToRemove(
            model_name=self.name, filter_on={**self.scopingAttrs, **self.static}
        )

    def process_row(self) -> UploadResult:
        return self._handle_row(skip_match=False, allow_null=True)

    def force_upload_row(self) -> UploadResult:
        return self._handle_row(skip_match=True, allow_null=True)

    def match_row(self) -> UploadResult:
        return BoundMustMatchTable(*self).process_row()

    def save_row(self, force=False) -> UploadResult:
        current_id = self.current_id
        if current_id is None:
            return self.force_upload_row()
        update_table = BoundUpdateTable(*self)
        return (
            update_table.process_row()
            if force
            else update_table.process_row_with_null()
        )

    def _get_reference(self, should_cache=True) -> ModelWithTable | None:
        model: ModelWithTable = self.django_model
        current_id = self.current_id

        if current_id is None:
            return None

        cache_key = self._reference_cache_key
        cache_hit = None if self.cache is None else self.cache.get(cache_key, None)

        if cache_hit is not None:
            if not should_cache:
                # As an optimization, for the first update, return the cached one, but immediately evict it.
                # Currently, it is not possible for more than 1 successive write-intent access to _get_reference so this is very good for it.
                # If somewhere, somehow, we do have more than that, this algorithm still works, since the read/write table evicts it.
                # Eample: If we do have more than 1, the first one will evict it, and then the second one will refetch it (won't get a cache hit) -- cache coherency not broken
                # Using pop as a _different_ memory optimization.
                assert self.cache is not None
                self.cache.pop(cache_key)
            return cache_hit

        reference_record = safe_fetch(model, {"id": current_id}, self.current_version)

        if should_cache and self.cache is not None:
            self.cache[cache_key] = reference_record

        return reference_record

    def _resolve_reference_attributes(self, model, reference_record) -> dict[str, Any]:

        return resolve_reference_attributes(
            [
                *self.scopingAttrs.keys(),
                *self.strong_ignore,
                *self.toOne.keys(),
                *self.toMany.keys(),
            ],
            model,
            reference_record,
        )

    def _has_many_to_many_input(self) -> bool:
        for name, records in self.toMany.items():
            is_many_to_many = self.django_model._meta.get_field(name).many_to_many
            for record in records:
                if is_many_to_many and not record.get_django_predicates(
                    should_defer_match=True,
                ).is_reducible():
                    return True
                if isinstance(record, BoundUploadTable) and record._has_many_to_many_input():
                    return True
        return False

    def _handle_row(self, skip_match: bool, allow_null: bool) -> UploadResult:
        model = self.django_model
        if self.disambiguation is not None:
            selected = model.objects.filter(pk=self.disambiguation).first()
            if selected is not None:
                return self._matched_result(
                    Matched(
                        id=self.disambiguation, info=ReportInfo(self.name, [], None)
                    ),
                    {} if self.must_match() else self._links_under_to_ones(selected),
                )

        info = ReportInfo(
            tableName=self.name,
            columns=[pr.column for pr in self.parsedFields],
            treeInfo=None,
        )

        current_id = self.current_id

        assert current_id != NULL_RECORD, "found handling a NULL record!"

        to_one_results = self._process_to_ones()

        if any(result.get_id() == "Failure" for result in to_one_results.values()):
            return UploadResult(PropagatedFailure(), to_one_results, {})

        attrs = {
            fieldname_: value
            for parsedField in self.parsedFields
            for fieldname_, value in parsedField.upload.items()
        }

        # This is very handy to check for whether the entire record needs to be skipped or not.
        # This also returns predicates for to-many, we if this is empty, we really are a null record

        is_edit_table = isinstance(self, BoundUpdateTable)
        try:
            filter_predicate = self.get_django_predicates(
                should_defer_match=self._should_defer_match,
                to_one_override=to_one_results,
                consider_dependents=is_edit_table,
                is_origin=True,
                origin_is_editable=is_edit_table
            )
        except ContetRef as e:
            # Not sure if there is a better way for this. Consider moving this to binding.
            return UploadResult(
                to_failed_business_rule(e, info), to_one_results, {}
            )

        attrs = {
            **(
                {}
                if self.auditor.props.batch_edit_prefs['deferForNullCheck']
                else self._resolve_reference_attributes(model, self._get_reference())
            ),
            **attrs,
        }

        if (
            all(v is None for v in attrs.values())
            and not filter_predicate.filters
            and not self._has_many_to_many_input()
        ) and allow_null:
            # nothing to upload
            return UploadResult(NullRecord(info), to_one_results, {})
        if not skip_match:
            assert not is_edit_table, "Trying to match update table!"

            if not filter_predicate.filters and self.current_id is not None:
                # Technically, we'll get always the empty predicate back if self.current_id is None
                # So, we can skip the check for "self.current_id is not None:". But, it 
                # is an optimization (a micro-one)
                filter_predicate = self.get_django_predicates(
                    should_defer_match=self._should_defer_match,
                    # to_one_results should be completely empty (or all nulls)
                    # Having it here is an optimization.
                    to_one_override=to_one_results,
                    consider_dependents=False,
                    # Don't necessarily reduce the empty fields now.
                    is_origin=False,
                    origin_is_editable=False
                )

            match = self._match(filter_predicate, info) if filter_predicate.filters else None
            if match:
                if isinstance(match, Matched) and not self.must_match():
                    selected = model.objects.filter(pk=match.id).first()
                    if selected is not None:
                        nested_links = self._links_under_to_ones(selected)
                        to_one_results = {
                            name: _merge_link_results(to_one_results.get(name), result)
                            for name, result in nested_links.items()
                        } | {
                            name: result
                            for name, result in to_one_results.items()
                            if name not in nested_links
                        }
                return self._matched_result(match, to_one_results)

        return self._do_upload(model, to_one_results, info)

    def _links_under_to_ones(self, parent) -> dict[str, UploadResult]:
        results = {}
        for name, record in Func.sort_by_key(self.toOne):
            if not isinstance(record, BoundUploadTable) or record.must_match():
                continue
            field = parent._meta.get_field(name)
            if not field.many_to_one:
                continue
            related = getattr(parent, name)
            if related is None:
                continue
            to_ones = record._links_under_to_ones(related)
            to_many = (
                record._handle_to_many(False, related.pk, record.django_model, links_only=True)
                if record._has_many_to_many_input()
                else {}
            )
            if to_ones or to_many:
                match = Matched(related.pk, ReportInfo(record.name, [], None))
                results[name] = UploadResult(match, to_ones, to_many)
        return results

    def _matched_result(
        self, match: Matched | MatchedMultiple, to_one_results: dict[str, UploadResult]
    ) -> UploadResult:
        links = (
            self._handle_to_many(False, match.id, self.django_model, links_only=True)
            if isinstance(match, Matched) and not self.must_match()
            else {}
        )
        return UploadResult(match, to_one_results, links)

    def _process_to_ones(self) -> dict[str, UploadResult]:
        return {
            fieldname: to_one_def.process_row()
            for fieldname, to_one_def in Func.sort_by_key(
                self.toOne
            )  # make the upload order deterministic
            # we don't care about being able to process one-to-one. Instead, we include them in the matching predicates.
            # this allows handing "MatchedMultiple" case of one-to-ones more gracefully, while allowing us to include them
            # in the matching. See "test_ambiguous_one_to_one_match" in testuploading.py.
            if not to_one_def.is_one_to_one()
        }

    def _match(
        self, predicates: DjangoPredicates, info: ReportInfo
    ) -> Matched | MatchedMultiple | None:

        cache_key = predicates.get_cache_key(self.name)

        cache_hit: list[int] | None = (
            self.cache.get(cache_key, None) if self.cache is not None else None
        )
        if cache_hit is not None:
            ids = cache_hit
        else:
            query = predicates.apply_to_query(self.name).values_list("id", flat=True)
            current_id = self.current_id
            ids = []
            if current_id is not None:
                # Consider user added a column in query which is not unique. We'll always get more than one match in that case. That is, very likely, not the intended
                # behaviour is. To handle that case, run the query twice. First, using the id we have, then without it, if we don't find a match.
                # I don't want to cache this, since we got lucky. we can't naively compare the attributes though, we'll incorrectly ignore
                # filters on to-many in that case. can't get more than one match though. I guess we could cache this if we add id to predicates...
                query_with_self = query.filter(id=current_id)
                ids = list(query_with_self)
            if not ids:
                query = query[:10]
                ids = list(query.values_list("id", flat=True))
                if self.cache is not None and ids:
                    self.cache[cache_key] = ids

        n_matched = len(ids)
        if n_matched > 1:
            if self._disambiguation_pick_first():
                return Matched(id=ids[0], info=info)
            return MatchedMultiple(ids=ids, key=repr(cache_key), info=info)
        elif n_matched == 1:
            return Matched(id=ids[0], info=info)
        else:
            return None

    def _disambiguation_pick_first(self) -> bool:
        """Disambiguate by picking the first record if any field uses 'pickFirst'."""
        for p in self.parsedFields:
            if p.filter_on and p.disambiguation_behavior == "pickFirst":
                return True
        return False

    def _check_missing_required(self) -> ParseFailures | None:
        missing_requireds = [
            # TODO: there should probably be a different structure for
            # missing required fields than ParseFailure
            WorkBenchParseFailure(parsedField.missing_required, {}, parsedField.column)
            for parsedField in self.parsedFields
            if parsedField.missing_required is not None
        ]

        if missing_requireds:
            return ParseFailures(missing_requireds)

        return None

    def _do_upload(
        self,
        model: ModelWithTable,
        to_one_results: dict[str, UploadResult],
        info: ReportInfo,
    ) -> UploadResult:

        missing_required = self._check_missing_required()

        if missing_required is not None:
            return UploadResult(missing_required, to_one_results, {})

        attrs = {
            fieldname_: value
            for parsedField in self.parsedFields
            for fieldname_, value in parsedField.upload.items()
        }

        # by the time we get here, we know we need to so something.
        to_one_results = {
            **to_one_results,
            **{
                fieldname: to_one_def.force_upload_row()
                for fieldname, to_one_def in
                # Make the upload order deterministic (maybe? depends on if it matched I guess)
                # But because the records can't be shared, the unupload order shouldn't matter anyways...
                Func.sort_by_key(self.toOne)
                if to_one_def.is_one_to_one()
            },
        }

        to_one_ids: dict[str, int | None] = {}
        for field, result in to_one_results.items():
            id = result.get_id()
            if id == "Failure":
                return UploadResult(PropagatedFailure(), to_one_results, {})
            to_one_ids[field] = id

        new_attrs = {
            **attrs,
            **self.scopingAttrs,
            **self.static,
            **{
                model._meta.get_field(fieldname).attname: id  # type: ignore
                for fieldname, id in to_one_ids.items()
            },
            **(
                {"createdbyagent_id": self.uploadingAgentId}
                if model.specify_model.get_field("createdbyagent")
                and "createdbyagent" not in to_one_ids
                else {}
            ),
        }

        if self.current_id is None and self.name.lower() == "agent":
            new_attrs.setdefault("agenttype", 1)

        with transaction.atomic():
            try:
                if self.current_id is None:
                    uploaded = self._do_insert(model, new_attrs)
                else:
                    uploaded = self._do_clone(new_attrs)
                picklist_additions = self._do_picklist_additions()
            except (BusinessRuleException, IntegrityError) as e:
                return UploadResult(
                    to_failed_business_rule(e, info), to_one_results, {}
                )

        record = Uploaded(uploaded.id, info, picklist_additions)

        to_many_results = self._handle_to_many(False, record.get_id(), model)

        return UploadResult(record, to_one_results, to_many_results)

    def _handle_to_many(
        self, update: bool, parent_id: int, model: ModelWithTable, *, links_only=False
    ):
        return {
            fieldname: _upload_to_manys(
                model,
                parent_id,
                fieldname,
                update,
                records,
                # we don't care about checking for dependents if we aren't going to delete them!
                self.auditor.props.allow_delete_dependents and self._relationship_is_dependent(fieldname),
                self.auditor,
                links_only=links_only,
            )
            for fieldname, records in Func.sort_by_key(self.toMany)
            if not links_only
            or model._meta.get_field(fieldname).many_to_many
            or any(
                isinstance(record, BoundUploadTable)
                and record._has_many_to_many_input()
                for record in records
            )
        }

    def _do_insert(self, model, attrs) -> Any:
        inserter = self._get_inserter()
        return inserter(model, attrs)

    def _do_clone(self, attrs) -> Any:
        inserter = self._get_inserter()
        to_ignore = [
            *self.toOne.keys(),  # Don't touch mapped to-ones
            *self.toMany.keys(),  # Don't touch mapped to-manys
        ]
        return clone_record(
            self._get_reference(), inserter, self.to_one_fields, to_ignore, attrs
        )

    def _get_inserter(self):
        def _inserter(model, attrs):
            uploaded = model.objects.create(**attrs)
            self.auditor.insert(uploaded, None)
            return uploaded

        return _inserter

    def _do_picklist_additions(self) -> list[PicklistAddition]:
        added_picklist_items = []
        for parsedField in self.parsedFields:
            if parsedField.add_to_picklist is not None:
                a = parsedField.add_to_picklist
                pli = a.picklist.picklistitems.create(
                    value=a.value,
                    title=a.value,
                    createdbyagent_id=self.uploadingAgentId,
                )
                self.auditor.insert(pli, None)
                added_picklist_items.append(
                    PicklistAddition(
                        name=a.picklist.name, caption=a.column, value=a.value, id=pli.id
                    )
                )
        return added_picklist_items

    def delete_row(self, parent_obj=None) -> UploadResult:

        info = ReportInfo(
            tableName=self.name,
            columns=[pr.column for pr in self.parsedFields],
            treeInfo=None,
        )

        if self.current_id is None:
            return UploadResult(NullRecord(info), {}, {})
        # By the time we are here, we know if we can't have a not null to-one or to-many mapping.
        # So, we can just go ahead and follow the general delete protocol. Don't need version-control here.
        # Also caching still works (we'll, always, get a hit) because updates and deletes are independent (update wouldn't have been called).
        reference_record = self._get_reference(
            should_cache=False  # Need to evict the last copy, in case someone tries accessing it, we'll then get a stale record
        )

        assert reference_record is not None

        result: Deleted | FailedBusinessRule | None = None

        to_many_deleted: dict[str, list[UploadResult]] = {
            key: [record.delete_row() for record in records]
            for (key, records) in self.toMany.items()
            if self._relationship_is_dependent(key)
        }
        if any(
            isinstance(result.record_result, Deleted)
            for (results_per_key) in to_many_deleted.values()
            for result in results_per_key
        ):
            return UploadResult(PropagatedFailure(), {}, to_many_deleted)

        with transaction.atomic():
            try:
                # we don't care about deleting dependents, because if we get here, we either don't have any dependents OR we mapped all of them
                self.auditor.delete(reference_record, parent_obj)
                reference_record.delete()
                result = Deleted(self.current_id, info)
            except (BusinessRuleException, IntegrityError) as e:
                result = to_failed_business_rule(e, info)

        to_one_deleted: dict[str, UploadResult] = {
            key: value.delete_row()
            for (key, value) in self.toOne.items()
            if self._relationship_is_dependent(key)
        }
        assert result is not None
        return UploadResult(result, to_one_deleted, to_many_deleted)

    def _relationship_is_dependent(self, field_name) -> bool:
        django_model = self.django_model
        # One-to-ones can always be considered to be dependent
        if field_name in self.toOne and self.toOne[field_name].is_one_to_one():
            return True
        
        return django_model.specify_model.get_relationship_strict(field_name).dependent


class BoundOneToOneTable(BoundUploadTable):
    def is_one_to_one(self) -> bool:
        return True


class BoundMustMatchTable(BoundUploadTable):
    def must_match(self) -> bool:
        return True

    def force_upload_row(self) -> UploadResult:
        raise Exception("trying to force upload of must-match table")

    def _process_to_ones(self) -> dict[str, UploadResult]:
        return {
            fieldname: to_one_def.match_row()
            for fieldname, to_one_def in self.toOne.items()
            if not to_one_def.is_one_to_one()
        }

    def _do_upload(
        self, model, toOneResults: dict[str, UploadResult], info: ReportInfo
    ) -> UploadResult:
        return UploadResult(NoMatch(info), toOneResults, {})


def _upload_to_manys(
    parent_model, parent_id, parent_field, is_update, records, is_dependent, auditor, *, links_only=False
) -> list[UploadResult]:
    field = parent_model._meta.get_field(parent_field)
    if field.many_to_many:
        parent = parent_model.objects.get(pk=parent_id)
        links = getattr(parent, parent_field)
        results = []
        for record in records:
            if is_update and record.current_id is not None:
                result = record.save_row(force=True)
            else:
                result = record.process_row()
            related_id = result.get_id()
            if isinstance(related_id, int):
                auditor.pre_log(parent, 'update')
                auditor.pre_log(field.related_model, 'read')
                if not filter_by_collection(
                    field.related_model.objects.filter(pk=related_id), auditor.collection,
                ).exists():
                    results.append(UploadResult(to_failed_business_rule(
                        BusinessRuleException('The related record is outside the current collection.'),
                        result.record_result.info,
                    ), result.toOne, result.toMany))
                    continue
                link, created = links.through.objects.get_or_create(**{
                    links.source_field_name + '_id': parent_id,
                    links.target_field_name + '_id': related_id,
                })
                if created:
                    result = result._replace(created_link=CreatedLink(
                        parent_model._meta.model_name, parent_field, link.pk,
                    ))
            results.append(result)
        return results

    fk_field = field.remote_field.attname
    bound_tables = [
        record._replace(
            disambiguation=None, static={**record.static, fk_field: parent_id}
        )
        for record in records
    ]
    if links_only:
        results = []
        for record in bound_tables:
            if not isinstance(record, BoundUploadTable) or not record._has_many_to_many_input():
                continue
            result = record.match_row()
            if isinstance(result.record_result, Matched):
                result = result._replace(toMany=record._handle_to_many(
                    False, result.record_result.id, record.django_model, links_only=True,
                ))
            results.append(result)
        return results

    return [
        (
            record.force_upload_row()
            if not is_update
            else record.save_row(force=(not is_dependent))
        )
        for record in bound_tables
    ]


def _merge_link_results(existing: UploadResult | None, links: UploadResult) -> UploadResult:
    if existing is None:
        return links
    to_one = dict(existing.toOne)
    to_one.update(
        {
            name: _merge_link_results(to_one.get(name), result)
            for name, result in links.toOne.items()
        }
    )
    to_many = {**existing.toMany, **links.toMany}
    return existing._replace(toOne=to_one, toMany=to_many)


class BoundUpdateTable(BoundUploadTable):

    def process_row(self):
        return self._handle_row(skip_match=True, allow_null=False)

    def process_row_with_null(self):
        return self._handle_row(skip_match=True, allow_null=True)

    @property
    def _should_defer_match(self):
        # Complicated. consider the case where deferForMatch is true. In that case, we can't always just defer fields,
        # because during updates, we'd wrongly skip to-manys -- and possibly delete them -- if they contain field values (not visible) BUT get skipped due to above.
        # So, we handle it by always going by null_check ONLY IF we know we are doing an update, which we know at this point.
        return self.auditor.props.batch_edit_prefs['deferForNullCheck']

    def _handle_row(self, skip_match: bool, allow_null: bool):
        assert (
            self.disambiguation is None
        ), "Did not epect disambigution for update tables!"
        assert (
            self.match_payload is not None
        ), "Trying to perform a save on unhandled type of payload!"
        assert (
            self.current_id is not None
        ), "Did not find any identifier to go by. You likely meant to upload instead of save"

        current_id = self.current_id

        info = ReportInfo(
            tableName=self.name,
            columns=[pr.column for pr in self.parsedFields],
            treeInfo=None,
        )

        if current_id == NULL_RECORD:
            return UploadResult(NoChange(current_id, info), {}, {})

        return super()._handle_row(skip_match=True, allow_null=allow_null)

    def _process_to_ones(self) -> dict[str, UploadResult]:
        needs_reference_record = any(
            not uploadable.is_one_to_one()
            and hasattr(uploadable, "process_with_existing")
            for uploadable in self.toOne.values()
        )
        reference_record = (self._get_reference(should_cache=False)
                            if needs_reference_record else None)
        return {
            field_name: (
                to_one_def.save_row(force=(not self.auditor.props.allow_delete_dependents))
                if to_one_def.is_one_to_one()
                # This branch is for #8298. Also the PR #8400
                else to_one_def.save_row(force=True)
                if self._should_update_to_one_in_place(to_one_def)
                else
                # REFACTOR: Clean this up
                # This branch is for #8469. Also see PRs #8487 and #8498
                to_one_def.process_with_existing(
                    getattr(reference_record, field_name + "_id")
                )
                if hasattr(to_one_def, "process_with_existing")
                and reference_record
                and hasattr(reference_record, field_name + "_id")
                else to_one_def.process_row()
            )
            for field_name, to_one_def in Func.sort_by_key(self.toOne)
        }

    def _should_update_to_one_in_place(self, to_one_def) -> bool:
        return (
            getattr(to_one_def, "preserveIdentity", False)
            and isinstance(getattr(to_one_def, "current_id", None), int)
        )

    def _do_upload(
        self, model, to_one_results: dict[str, UploadResult], info: ReportInfo
    ) -> UploadResult:

        missing_required = self._check_missing_required()

        if missing_required is not None:
            return UploadResult(missing_required, to_one_results, {})

        attrs = {
            **{
                fieldname_: value
                for parsedField in self.parsedFields
                for fieldname_, value in parsedField.upload.items()
            },
            **self.scopingAttrs,
            **self.static,
        }

        # .attname suffixes all relationship table names with '_id'
        to_one_ids = {
            model._meta.get_field(fieldname).attname: result.get_id()
            for fieldname, result in to_one_results.items()
        }

        # Should also always get a cache hit at this point, evict the hit.
        reference_record = self._get_reference(should_cache=False)

        assert reference_record is not None

        concrete_field_changes = BoundUpdateTable._field_changed(
            reference_record, attrs
        )

        if self._has_scoping_changes(concrete_field_changes) and not self._is_scope_change_allowed(concrete_field_changes):
            scope_change_error = ParseFailures([WorkBenchParseFailure("scopeChangeError", {}, self.parsedFields[0].column)])
            return UploadResult(scope_change_error, {}, {})

        # finds -to-ones that have been changed and that 
        # need to be logged in the audit log and committed to the database
        to_one_changes_ids = BoundUpdateTable._field_changed(reference_record, to_one_ids)

        to_one_matched_and_changed = {
            related: result._replace(
                record_result=MatchedAndChanged(*result.record_result)
            )
            for related, result in to_one_results.items()
            if isinstance(result.record_result, Matched)
            and model._meta.get_field(related).attname in to_one_changes_ids
        }

        to_one_results = {**to_one_results, **to_one_matched_and_changed}

        changed = len(concrete_field_changes) != 0

        if changed:
            modified_columns = [
                parsed.column
                for parsed in self.parsedFields
                if (
                    any(
                        fieldname in concrete_field_changes
                        for fieldname in parsed.upload.keys()
                    )
                )
            ]
            info = info._replace(columns=modified_columns)

        # Changed is just concrete field changes. We might have changed a to-one too.
        # This is done like this to avoid an unecessary save when we know there is no
        if changed or to_one_changes_ids:
            attrs = {
                **attrs,
                **to_one_ids,
                **(
                    {"modifiedbyagent_id": self.uploadingAgentId}
                    if hasattr(reference_record, "modifiedbyagent_id")
                    else {}
                ),
            }

            
            # this object has the same form as to_one_changes_ids
            # but the keys and field_name do not have the '_id' suffix
            # we pass this to the audit log to be consistent with how changing 
            # -to-ones  is logged when changes are made through forms
            to_one_changes_names = {
                model._meta.get_field(fieldname).name: FieldChangeInfo( 
                    field_name= model._meta.get_field(fieldname).name,
                    old_value=getattr(reference_record, model._meta.get_field(fieldname).attname),
                    new_value=newval.get_id()
                )
                for fieldname, newval in to_one_results.items() 
                if model._meta.get_field(fieldname).attname in to_one_changes_ids.keys()
            }


            with transaction.atomic():
                try:
                    updated = self._do_update(
                        reference_record,
                        [*to_one_changes_names.values(), *concrete_field_changes.values()],
                        **attrs,
                    )
                    picklist_additions = self._do_picklist_additions()
                except (BusinessRuleException, IntegrityError) as e:
                    return UploadResult(
                        to_failed_business_rule(e, info), to_one_results, {}
                    )

        record: Updated | NoChange = (
            Updated(updated.pk, info, picklist_additions)
            if changed
            else NoChange(reference_record.pk, info)
        )
        to_many_results = self._handle_to_many(True, record.get_id(), model)

        to_one_adjusted, to_many_adjusted = self._clean_up_fks(
            to_one_results, to_many_results
        )

        return UploadResult(record, to_one_adjusted, to_many_adjusted)
    
    def _has_scoping_changes(self, concrete_field_changes):
        return any(
            scoping_attr in concrete_field_changes
            for scoping_attr in self.scopingAttrs.keys()
        )
    
    # Edge case: Scope change is allowed for Loan -> division.
    # See: https://github.com/specify/specify7/pull/5417#issuecomment-2613245552
    def _is_scope_change_allowed(self, concrete_field_changes):
        if self.name == "Loan" and "division_id" in concrete_field_changes:
            return True
        
        return False

    def _do_update(self, reference_obj, dirty_fields, **attrs):
        # TODO: Try handling parent_obj. Quite complicated and ugly.
        self.auditor.update(reference_obj, None, dirty_fields)
        for key, value in attrs.items():
            setattr(reference_obj, key, value)
        if hasattr(reference_obj, "version"):
            # Consider using bump_version here.
            # I'm not doing it for performance reasons -- we already checked our version at this point, and have a lock, so can just increment the version.
            setattr(reference_obj, "version", getattr(reference_obj, "version") + 1)
        reference_obj.save()
        return reference_obj

    def _do_insert(self):
        raise Exception("Attempting to insert into a save table directly!")

    def force_upload_row(self) -> UploadResult:
        raise Exception(
            "Attempting to force upload! Can't force upload to a save table"
        )

    def _clean_up_fks(
        self,
        to_one_results: dict[str, UploadResult],
        to_many_results: dict[str, list[UploadResult]],
    ) -> tuple[dict[str, UploadResult], dict[str, list[UploadResult]]]:

        to_one_deleted = {
            key: uploadable.delete_row()  # type: ignore
            for (key, uploadable) in self.toOne.items()
            if self._relationship_is_dependent(key)
            and isinstance(to_one_results[key].record_result, NullRecord)
        }

        to_many_deleted = {
            key: [
                (
                    uploadable.delete_row()
                    if isinstance(result.record_result, NullRecord)
                    else result
                )
                for (result, uploadable) in zip(to_many_results[key], uploadables)
            ]
            for (key, uploadables) in self.toMany.items()
            if self._relationship_is_dependent(key)
        }

        return {**to_one_results, **to_one_deleted}, {
            **to_many_results,
            **to_many_deleted,
        }

    @staticmethod
    def _field_changed(reference_record, attrs: dict[str, Any]):
        def is_equal(old, new):
            if isinstance(old, Decimal):
                return float(old) == new
            
            return old == new
                
        return {
            key: FieldChangeInfo(field_name=key, old_value=getattr(reference_record, key), new_value=new_value)  # type: ignore
            for (key, new_value) in attrs.items()
            if not is_equal(getattr(reference_record, key), new_value)
        }
