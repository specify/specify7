from email.policy import strict
import logging
from collections import namedtuple
from typing import Any, NamedTuple, Literal

from .query_ops import QueryOps, QUERYFIELD_OPERATION_NUMBER
from .queryfieldspec import QueryFieldSpec
from .attachment_urls import (
    ATTACHMENT_URL_AGGREGATOR, attachment_link_relationship,
    validate_attachment_aggregate_filter,
)

logger = logging.getLogger(__name__)


QUREYFIELD_SORT_T = Literal[
    0,  # NONE
    1,  # Ascending
    2  # Descending
]


def _filter_is_absent(op_num, value, negate):
    value_required = QueryOps.OPERATIONS[op_num] not in (
        "op_true", "op_false", "op_empty", "op_trueornull", "op_falseornull",
    )
    return value == "" and value_required and not negate


# REFACTOR: Base QueryField from this class, or merge the two classes
class EphemeralField(NamedTuple):
    stringId: str
    isRelFld: bool
    operStart: QUERYFIELD_OPERATION_NUMBER
    startValue: str
    isNot: bool
    isDisplay: bool
    sortType: QUREYFIELD_SORT_T
    formatName: str
    isStrict: bool


def fields_from_json(json_fields) -> list["QueryField"]:
    """Given deserialized json data representing an array of SpQueryField
    records, return an array of QueryField objects that can build the
    corresponding sqlalchemy query.
    """

    def ephemeral_field_from_json(json: dict[str, Any]):
        return EphemeralField(
            **{field: json.get(field.lower(), None) for field in EphemeralField._fields}
        )

    field_specs = [
        QueryField.from_spqueryfield(ephemeral_field_from_json(data))
        for data in sorted(json_fields, key=lambda field: field["position"])
    ]

    return field_specs


class QueryField(NamedTuple):
    fieldspec: QueryFieldSpec
    op_num: QUERYFIELD_OPERATION_NUMBER
    value: str | None
    negate: bool
    display: bool
    format_name: str | None
    sort_type: QUREYFIELD_SORT_T
    strict: bool = False

    @classmethod
    def from_spqueryfield(cls, field: EphemeralField, value: str | None=None):
        logger.info("processing field from %r", field)
        fieldspec = QueryFieldSpec.from_stringid(
            field.stringId, field.isRelFld)

        if field.isRelFld:
            if (
                field.formatName == ATTACHMENT_URL_AGGREGATOR
                and fieldspec.is_relationship()
                and fieldspec.get_field().type in ('one-to-many', 'many-to-many')
                and attachment_link_relationship(fieldspec.table) is not None
            ):
                filter_value = field.startValue if value is None else value
                op_num = (
                    None if _filter_is_absent(field.operStart, filter_value, field.isNot)
                    else field.operStart
                )
                validate_attachment_aggregate_filter(op_num, field.isNot)
            # force no filtering on formatted / aggregated fields
            value = ""

        return cls(
            fieldspec=fieldspec,
            op_num=field.operStart,
            value=field.startValue if value is None else value,
            negate=field.isNot,
            display=field.isDisplay,
            format_name=field.formatName,
            sort_type=field.sortType,
            strict=field.isStrict,
        )

    def add_to_query(self, query, no_filter=False, formatauditobjs=False, collection=None, user=None):
        logger.info("adding field %s", self)
        no_filter = no_filter or _filter_is_absent(self.op_num, self.value, self.negate)

        return self.fieldspec.add_to_query(
            query,
            value=self.value,
            op_num=None if no_filter else self.op_num,
            negate=self.negate,
            formatter=self.format_name,
            formatauditobjs=formatauditobjs,
            strict=self.strict,
            collection=collection,
            user=user,
        )
