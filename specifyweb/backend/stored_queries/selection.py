from typing import Literal, TypedDict

from django.core.exceptions import BadRequest
from sqlalchemy import false

from specifyweb.backend.stored_queries.query_construct_model import QueryConstruct


MAX_SELECTION_IDS = 10000


class QuerySelection(TypedDict):
    mode: Literal["include", "exclude"]
    ids: list[int]


def parse_selection(value: object) -> QuerySelection | None:
    if value is None:
        return None
    if not isinstance(value, dict) or value.get("mode") not in ("include", "exclude"):
        raise BadRequest("Selection mode must be 'include' or 'exclude'.")
    ids = value.get("ids")
    if (
        not isinstance(ids, list)
        or len(ids) > MAX_SELECTION_IDS
        or any(type(record_id) is not int or record_id <= 0 for record_id in ids)
    ):
        raise BadRequest(
            f"Selection must contain at most {MAX_SELECTION_IDS} positive integer IDs."
        )
    return {"mode": value["mode"], "ids": list(dict.fromkeys(ids))}


def _resolve_inclusive_selection(query_construct: QueryConstruct, id_field, selection: QuerySelection) -> QueryConstruct:
    requested_ids = selection["ids"]
    if requested_ids:
        return query_construct.where(id_field.in_(requested_ids))
    return query_construct.where(false())

def _resolve_exclusive_selection(query_construct: QueryConstruct, id_field, selection: QuerySelection) -> QueryConstruct:
    excluded_ids = selection["ids"]
    if excluded_ids:
        return query_construct.where(~id_field.in_(excluded_ids))
    return query_construct

def apply_selection(query: QueryConstruct, id_field, selection: QuerySelection | None) -> QueryConstruct:
    if selection is None:
        return query
    if selection["mode"] == "include":
        return _resolve_inclusive_selection(query, id_field, selection)
    return _resolve_exclusive_selection(query, id_field, selection)
