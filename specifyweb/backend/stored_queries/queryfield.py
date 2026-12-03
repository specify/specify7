import logging
from typing import Any, NamedTuple, Literal
from enum import unique, IntEnum

from .query_ops import QueryOps
from .queryfieldspec import QueryFieldSpec

logger = logging.getLogger(__name__)


@unique
class QueryfieldOperation(IntEnum):
    LIKE = 0
    EQUALS = 1
    GREATER_THAN = 2
    LESS_THAN = 3
    GREATER_THAN_OR_EQUALS = 4
    LESS_THAN_OR_EQUALS = 5
    TRUE = 6
    FALSE = 7
    ANY = 8 # aka Don't Care
    BETWEEN = 9
    IN = 10
    CONTAINS = 11
    EMPTY = 12 # aka Null
    TRUE_OR_EMPTY = 13
    FALSE_OR_EMPTY = 14
    STARTS_WITH = 15
    AGE_RANGE = 16
    AGE_PERIOD = 17
    ENDS_WITH = 18

QUREYFIELD_SORT_T = Literal[
    0,  # NONE
    1,  # Ascending
    2  # Descending
]

# REFACTOR: Base QueryField from this class, or merge the two classes
class EphemeralField(NamedTuple):
    stringId: str
    isRelFld: bool
    operStart: QueryfieldOperation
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
    op_num: QueryfieldOperation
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
        value_required_for_filter = QueryOps.OPERATIONS[self.op_num] not in (
            "op_true",  # 6
            "op_false",  # 7
            "op_empty",  # 12
            "op_trueornull",  # 13
            "op_falseornull",  # 14
        )

        no_filter = no_filter or (
            self.value == "" and value_required_for_filter and not self.negate
        )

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
