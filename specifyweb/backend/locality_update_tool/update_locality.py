import json
import traceback

from typing import get_args as get_typing_args, Any, Literal, NamedTuple, TypedDict
from collections.abc import Callable
from datetime import datetime
from django.db import transaction
from django.core.serializers.json import DjangoJSONEncoder
from celery.exceptions import Ignore

import specifyweb.specify.models as spmodels

from specifyweb.celery_tasks import LogErrorsTask, app
from specifyweb.specify.datamodel import datamodel
from specifyweb.backend.notifications.models import LocalityUpdate, LocalityUpdateRowResult, Message
from specifyweb.backend.workbench.upload.parse import ParseFailureKey, parse_field as _parse_field, ParseFailure as BaseParseFailure, ParseSucess as BaseParseSuccess
from specifyweb.specify.utils.autonumbering import (
    assign_autonumbers, lock_numbering_scope, prepare_formatted_fields, scoped_formatter,
)
from specifyweb.specify.utils.uiformatters import AutonumberOverflowException, get_uiformatter, get_uiformatters

LocalityParseErrorMessageKey = Literal[
    'guidHeaderNotProvided',
    'noLocalityMatchingGuid',
    'multipleLocalitiesWithGuid',
]

# constructs a list with the string literals defined in the
# base ParseFailureKey and LocalityParseErrorMessageKey types
localityParseErrorMessages: list[LocalityParseErrorMessageKey] = list(
    set(get_typing_args(LocalityParseErrorMessageKey)) | set(get_typing_args(ParseFailureKey)))

updatable_locality_fields = ['latitude1', 'longitude1', 'datum']
updatable_geocoorddetail_fields = [
    field.name.lower() for field in datamodel.get_table_strict('Geocoorddetail').fields]

UpdateModel = Literal['Locality', 'Geocoorddetail']

localityupdate_parse_success = {
    "type": "array",
    "items": {
        "type": "object",
        "properties": {
            "locality": {
                "type": "object"
            },
            "geocoorddetail": {
                "oneOf": [
                    {
                        "type": "object"
                    },
                    {
                        "type": "null"
                    }
                ]
            },
            "locality_id": {
                "type": "number",
                "minimum": 0
            },
            "row_number": {
                "type": "number",
                "minimum": 1
            }
        },
        "required": ["locality", "geocoorddetail", "locality_id", "row_number"],
        "additionalProperties": False
    }
}

localityupdate_parse_error = {
    "type": "array",
    "items": {
            "type": "object",
            "properties": {
                "message": {
                    "description": "Keys for errors which occured during parsing",
                    "type": "string",
                    "enum": localityParseErrorMessages
                },
                "field": {
                    "description": "The field name which had the parsing error",
                    "type": "string"
                },
                "payload": {
                    "description": "An object containing data relating to the error",
                    "type": "object",
                    "example": {'badType': 'Preson', 'validTypes': ['Organization', 'Person', 'Other', 'Group']}
                },
                "rowNumber": {
                    "type": "integer",
                    "minimum": 1
                }
            },
        "required": ["message", "field", "payload", "rowNumber"],
        "additionalProperties": False
    }
}

Progress = Callable[[str, int, int], None]


class LocalityUpdateStatus:
    PENDING = 'PENDING'
    PARSING = 'PARSING'
    PARSED = 'PARSED'
    PROGRESS = 'PROGRESS'
    SUCCEEDED = 'SUCCEEDED'
    ABORTED = 'ABORTED'
    PARSE_FAILED = 'PARSE_FAILED'
    FAILED = 'FAILED'


def update_is_pending(task_id):
    return LocalityUpdate.objects.filter(taskid=task_id, status=LocalityUpdateStatus.PENDING).exists()


@transaction.atomic
def fail_pending_update(task_id, exc):
    pending = LocalityUpdate.objects.filter(taskid=task_id, status=LocalityUpdateStatus.PENDING)
    if pending.update(status=LocalityUpdateStatus.FAILED):
        update = LocalityUpdate.objects.get(taskid=task_id)
        Message.objects.create(user=update.specifyuser, content=json.dumps({
            'type': 'localityupdate-failed',
            'taskid': task_id,
            'traceback': str(exc),
        }))


class LocalityUpdateTask(LogErrorsTask):
    def on_failure(self, exc, task_id, args, kwargs, einfo):
        if isinstance(exc, AutonumberOverflowException):
            fail_pending_update(task_id, exc)
        return super().on_failure(exc, task_id, args, kwargs, einfo)


@app.task(base=LocalityUpdateTask, bind=True)
def update_locality_task(self, collection_id: int, column_headers: list[str], data: list[list[str]], create_recordset: bool) -> None:
    def progress(state, current: int, total: int):
        self.update_state(state=state, meta={
                          'current': current, 'total': total})

    collection = spmodels.Collection.objects.get(id=collection_id)

    with transaction.atomic():
        if not update_is_pending(self.request.id):
            raise Ignore()
        results = upload_locality_set(
            collection, column_headers, data, progress)

        lu = resolve_localityupdate_result(
            self.request.id, results, collection, create_recordset)

        if results['type'] == 'ParseError':
            self.update_state(LocalityUpdateStatus.PARSE_FAILED, meta={
                              "errors": [error.to_json() for error in results["errors"]]})

            Message.objects.create(user=lu.specifyuser, content=json.dumps({
                'type': 'localityupdate-parse-failed',
                'taskid': lu.taskid,
                'errors': [error.to_json() for error in results["errors"]]
            }))
        elif results['type'] == 'Uploaded':
            recordset_id = None if lu.recordset is None else lu.recordset.pk
            localitites = []
            geocoorddetails = []
            for row in results["results"]:
                localitites.append(row["locality"])
                if row["geocoorddetail"]:
                    geocoorddetails.append(row["geocoorddetail"])
            self.update_state(state=LocalityUpdateStatus.SUCCEEDED, meta={
                              "recordsetid": recordset_id, "localities": localitites, "geocoorddetails": geocoorddetails})

            Message.objects.create(user=lu.specifyuser, content=json.dumps({
                'type': 'localityupdate-succeeded',
                'taskid': lu.taskid,
                'recordsetid': recordset_id,
                "localities": localitites,
                "geocoorddetails": geocoorddetails
            }))

    # prevent Celery from overriding the State of the Task
    raise Ignore()


@app.task(base=LocalityUpdateTask, bind=True)
def parse_locality_task(self, collection_id: int, column_headers: list[str], data: list[list[str]]):
    def progress(state, current: int, total: int):
        self.update_state(state=state, meta={
                          'current': current, 'total': total})

    collection = spmodels.Collection.objects.get(id=collection_id)

    with transaction.atomic():
        if not update_is_pending(self.request.id):
            raise Ignore()
        to_upload, errors = parse_locality_set(
            collection, column_headers, data, progress)

        lu = resolve_localityupdate_result(
            self.request.id, (to_upload, errors), collection)

        if lu.status == LocalityUpdateStatus.PARSE_FAILED:
            self.update_state(LocalityUpdateStatus.PARSE_FAILED, meta={
                              "errors": [error.to_json() for error in errors]})

            Message.objects.create(user=lu.specifyuser, content=json.dumps({
                'type': 'localityupdate-parse-failed',
                'taskid': lu.taskid,
                'errors': [error.to_json() for error in errors]
            }))

        elif lu.status == LocalityUpdateStatus.PARSED:
            localitites = len(to_upload)
            geocoorddetails = 0
            for parsed in to_upload:
                if parsed['geocoorddetail'] is not None:
                    geocoorddetails += 1

            self.update_state(LocalityUpdateStatus.PARSED, meta={
                "localitites": localitites,
                "geocoorddetails": geocoorddetails
            })
            Message.objects.create(user=lu.specifyuser, content=json.dumps({
                'type': 'localityupdate-parse-succeeded',
                'taskid': lu.taskid,
                "localitites": localitites,
                "geocoorddetails": geocoorddetails
            }))

    # prevent Celery from overriding the State of the Task
    raise Ignore()

# REFACTOR: Move all these types and classes to the top of the file.
class JSONParseError(TypedDict):
    message: str
    field: str
    payload: dict[str, Any]
    rowNumber: int


class ParseError(NamedTuple):
    message: ParseFailureKey | LocalityParseErrorMessageKey
    field: str | None
    payload: dict[str, Any] | None
    row_number: int | None

    @classmethod
    def from_parse_failure(cls, parse_failure: BaseParseFailure, field: str, row_number: int):
        return cls(message=parse_failure.message, field=field, payload=parse_failure.payload, row_number=row_number)

    def to_json(self) -> JSONParseError:
        return {"message": self.message, "field": self.field, "payload": self.payload, "rowNumber": self.row_number}


class ParsedRow(TypedDict):
    row_number: int
    locality: dict[str, Any]
    geocoorddetail: dict[str, Any] | None
    locality_id: int


class ParseSuccess(NamedTuple):
    payload: dict[str, Any]
    model: UpdateModel
    locality_id: int | None
    row_number: str | None

    @classmethod
    def from_base_parse_success(cls, parse_success: BaseParseSuccess, model: UpdateModel, locality_id: int | None, row_number: int):
        return cls(parse_success.payload, model, locality_id, row_number)


class UploadSuccessRow(TypedDict):
    locality: int
    geocoorddetail: int | None


class UploadSuccess(TypedDict):
    type: Literal["Uploaded"]
    results: list[UploadSuccessRow]


class UploadParseError(TypedDict):
    type: Literal["ParseError"]
    errors: list[ParseError]


@transaction.atomic
def resolve_localityupdate_result(
    taskid: str,
    results: tuple[list[ParsedRow], list[ParseError]] | UploadSuccess | UploadParseError,
    collection,
    create_recordset: bool = False
) -> LocalityUpdate:

    # Lock only at completion so cancellation can still interrupt a running upload.
    # Ignore propagates through the worker transaction, rolling back its writes.
    lu = LocalityUpdate.objects.select_for_update().get(taskid=taskid)
    if lu.status != LocalityUpdateStatus.PENDING:
        raise Ignore()

    lu.results.get_queryset().delete()

    # the results come from parse_locality_set
    if isinstance(results, tuple):
        to_upload, errors = results
        if len(errors) > 0:
            lu.status = LocalityUpdateStatus.PARSE_FAILED
            for error in errors:
                result = error.to_json()
                LocalityUpdateRowResult.objects.create(
                    localityupdate=lu,
                    rownumber=result["rowNumber"],
                    result=json.dumps(result, cls=DjangoJSONEncoder)
                )
        else:
            lu.status = LocalityUpdateStatus.PARSED
            for parsed in to_upload:
                LocalityUpdateRowResult.objects.create(
                    localityupdate=lu,
                    rownumber=parsed["row_number"],
                    result=json.dumps(parsed, cls=DjangoJSONEncoder)
                )

    # the results come from upload_locality_set
    else:
        if results['type'] == 'ParseError':
            lu.status = LocalityUpdateStatus.PARSE_FAILED
            for error in results['errors']:
                result = error.to_json()
                LocalityUpdateRowResult.objects.create(
                    localityupdate=lu,
                    rownumber=error.row_number,
                    result=json.dumps(result, cls=DjangoJSONEncoder)
                )

        elif results['type'] == 'Uploaded':
            lu.status = LocalityUpdateStatus.SUCCEEDED
            localities = []
            for index, row in enumerate(results['results']):
                row_number = index + 1
                localities.append(row['locality'])

                LocalityUpdateRowResult.objects.create(
                    localityupdate=lu,
                    rownumber=row_number,
                    result=json.dumps(row, cls=DjangoJSONEncoder)
                )

            lu.recordset = create_localityupdate_recordset(
                collection, lu.specifyuser, localities) if create_recordset else None

    lu.save()

    return lu


def parse_locality_set(collection, raw_headers: list[str], data: list[list[str]], progress: Progress | None = None) -> tuple[list[ParsedRow], list[ParseError]]:
    errors: list[ParseError] = []
    to_upload: list[ParsedRow] = []

    headers = [header.strip().lower() for header in raw_headers]

    if 'guid' not in headers:
        errors.append(ParseError(message='guidHeaderNotProvided',
                      field=None, payload=None, row_number=None))
        return to_upload, errors

    guid_index = headers.index('guid')
    updatable_locality_fields_index = [{'field': field, 'index': headers.index(
        field)} for field in headers if field.lower() in updatable_locality_fields]

    geocoorddetail_fields_index = [{'field': field, 'index': headers.index(
        field)} for field in headers if field.lower() in updatable_geocoorddetail_fields]

    processed = 0
    total = len(data)

    for row_number, row in enumerate(data, start=1):
        guid = row[guid_index]
        locality_query = spmodels.Locality.objects.filter(guid=guid, discipline=collection.discipline)
        if len(locality_query) == 0:
            errors.append(ParseError(message='noLocalityMatchingGuid', field='guid',
                          payload={'guid': guid}, row_number=row_number))

        if len(locality_query) > 1:
            errors.append(ParseError(message='multipleLocalitiesWithGuid', field=None, payload={'guid': guid, 'localityIds': list(
                locality.id for locality in locality_query)}, row_number=row_number))

        locality_values = [{'field': dict['field'], 'value': row[dict['index']].strip()}
                           for dict in updatable_locality_fields_index]

        geocoorddetail_values = [{'field': dict['field'], 'value': row[dict['index']].strip()}
                                 for dict in geocoorddetail_fields_index]

        locality_id: int | None = None if len(
            locality_query) != 1 else locality_query[0].id

        parsed_locality_fields = [parse_field(
            collection, 'Locality', dict['field'], dict['value'], locality_id, row_number) for dict in locality_values if dict['value'].strip() != ""]

        parsed_geocoorddetail_fields = [parse_field(
            collection, 'Geocoorddetail', dict["field"], dict['value'], locality_id, row_number) for dict in geocoorddetail_values if dict['value'].strip() != ""]

        parsed_row, parsed_errors = merge_parse_results(
            [*parsed_locality_fields, *parsed_geocoorddetail_fields], locality_id, row_number)

        errors.extend(parsed_errors)
        to_upload.append(parsed_row)

        if progress is not None:
            processed += 1
            progress(LocalityUpdateStatus.PARSING, processed, total)

    return to_upload, errors


def parse_field(collection, table_name: UpdateModel, field_name: str, field_value: str, locality_id: int | None, row_number: int):
    ui_formatter = get_uiformatter(collection, table_name, field_name)
    parsed = _parse_field(table_name, field_name, field_value, scoped_formatter(ui_formatter, collection, defer_numbering=True))

    if isinstance(parsed, BaseParseFailure):
        return ParseError.from_parse_failure(parsed, field_name, row_number)
    else:
        return ParseSuccess.from_base_parse_success(parsed, table_name, locality_id, row_number)


def merge_parse_results(results: list[ParseSuccess | ParseError], locality_id: int, row_number: int) -> tuple[ParsedRow, list[ParseError]]:
    to_upload: ParsedRow = {
        "locality_id": locality_id,
        "row_number": row_number,
        "locality": {},
        "geocoorddetail": {}
    }
    errors = []
    for result in results:
        if isinstance(result, ParseError):
            errors.append(result)
        else:
            to_upload[result.model.lower()].update(result.payload)

    if len(to_upload['geocoorddetail']) == 0:
        to_upload['geocoorddetail'] = None

    return to_upload, errors


def upload_locality_set(
        collection,
        column_headers: list[str],
        data: list[list[str]],
        progress: Progress | None = None) -> UploadSuccess | UploadParseError:
    to_upload, errors = parse_locality_set(
        collection, column_headers, data, progress)

    if len(errors) > 0:
        return {
            "type": "ParseError",
            "errors": errors
        }

    return upload_from_parsed(collection, to_upload, progress)


def upload_from_parsed(collection, uploadables: list[ParsedRow], progress: Progress | None = None) -> UploadSuccess:
    def save_row(obj, fields, row_number):
        # Keep the request mask until earlier rows are visible inside this transaction.
        pending, _ = prepare_formatted_fields(collection, None, obj, set(fields))
        for formatter, parts in pending:
            try:
                assign_autonumbers(collection, obj, [(formatter, parts)])
            except AutonumberOverflowException as exc:
                raise AutonumberOverflowException(
                    f"Row {row_number}, {formatter.field_name}: automatic numbering exhausted"
                ) from exc
        obj.save()

    processed = 0
    total = len(uploadables)

    uploaded: list[UploadSuccessRow] = [
        {"locality": None, "geocoorddetail": None} for _ in range(total)]

    with transaction.atomic():
        # Even a manual replacement can lock rows needed by a later allocation.
        detail_fields = {key for row in uploadables for key in (row['geocoorddetail'] or {})}
        replacements = {}
        defer_deletes = False
        if detail_fields:
            formats = get_uiformatters(collection, spmodels.Geocoorddetail(), None, detail_fields)
            if any(part.can_autonumber() for fmt in formats for variant in fmt.variants() for part in variant.fields):
                lock_numbering_scope(collection, spmodels.Geocoorddetail)
                defer_deletes = True

        for parsed_row in uploadables:
            locality_id = parsed_row["locality_id"]

            if locality_id is None:
                raise ValueError(
                    f"No matching Locality found on row {parsed_row['row_number']}")

            locality = spmodels.Locality.objects.get(id=locality_id, discipline=collection.discipline)

            # Queryset.update() is not used here as it does not send pre/post save signals
            for field, value in parsed_row['locality'].items():
                setattr(locality, field, value)
            save_row(locality, parsed_row['locality'], parsed_row['row_number'])
            uploaded[parsed_row['row_number'] -
                     1]["locality"] = locality_id

            if parsed_row['geocoorddetail'] is not None:
                if not defer_deletes:
                    locality.geocoorddetails.get_queryset().delete()
                geoCoordDetail = spmodels.Geocoorddetail(locality=locality, **parsed_row['geocoorddetail'])
                save_row(geoCoordDetail, parsed_row['geocoorddetail'], parsed_row['row_number'])
                if defer_deletes:
                    replacements[locality_id] = geoCoordDetail.pk
                uploaded[parsed_row["row_number"] -
                         1]["geocoorddetail"] = geoCoordDetail.pk

            if progress is not None:
                processed += 1
                progress(LocalityUpdateStatus.PROGRESS, processed, total)

        # Keep previous maxima visible until all rows have received their numbers.
        for locality_id, replacement in replacements.items():
            spmodels.Geocoorddetail.objects.filter(locality_id=locality_id).exclude(pk=replacement).delete()

    return {
        "type": "Uploaded",
        "results": uploaded
    }


# Example: Wed Jun 07 2023
DATE_FORMAT = r"%a %b %d %Y"


def create_localityupdate_recordset(collection, specifyuser, locality_ids: list[int]):

    locality_table_id = datamodel.get_table_strict('Locality').tableId

    date_as_string = datetime.now().strftime(DATE_FORMAT)

    with transaction.atomic():
        rs = spmodels.Recordset.objects.create(
            collectionmemberid=collection.id,
            dbtableid=locality_table_id,
            name=f"{date_as_string} Locality Update",
            specifyuser=specifyuser,
            type=0,
            version=0
        )
        for locality_id in locality_ids:
            spmodels.Recordsetitem.objects.create(
                recordid=locality_id,
                recordset=rs
            )

    return rs
