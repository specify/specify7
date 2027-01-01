



import json

from django import http
from django.core.exceptions import FieldDoesNotExist
from django.db.models import CharField, TextField
from django.views.decorators.http import require_GET, require_POST

from specifyweb.backend.permissions.permissions import (
    check_field_permissions, check_table_permissions, shared_numbering_checker,
)
from specifyweb.specify.api.crud import get_model
from specifyweb.specify.utils.autonumbering import highest_autonumbering_value
from specifyweb.specify.utils.uiformatters import (
    AutonumberOverflowException,
    FormatMismatch,
    get_uiformatter_by_name,
)
from specifyweb.specify.views import login_maybe_required, openapi


def _field_formatter(request, name):
    try:
        return get_uiformatter_by_name(request.specify_collection, request.specify_user, name)
    except KeyError:
        # Non-field definitions such as SearchDate have no fieldName.
        return None


@login_maybe_required
@require_GET
def next_autonumber(request: http.HttpRequest):
    collection = request.specify_collection
    formatter = _field_formatter(request, request.GET.get('formatter', ''))
    if formatter is None:
        return http.JsonResponse({'value': None})
    table_name = formatter.model_name.lower()
    field_name = formatter.field_name.lower()

    model = get_model(table_name)
    if model is None:
        return http.JsonResponse({'value': None})
    try:
        field = model._meta.get_field(field_name)
    except FieldDoesNotExist:
        return http.JsonResponse({'value': None})
    if not isinstance(field, (CharField, TextField)):
        return http.JsonResponse({'value': None})

    check_table_permissions(collection, request.specify_user_agent, model, 'read')
    check_field_permissions(collection, request.specify_user_agent, model, [field_name], 'read')
    try:
        formatter, parts = formatter.parse_input(request.GET.get('placeholder', ''))
        value = (
            highest_autonumbering_value(
                collection, model, formatter, parts,
                check_shared=shared_numbering_checker(request.specify_user, model, field_name),
            )
            if formatter.needs_autonumber(parts) else None
        )
    except (FormatMismatch, AutonumberOverflowException):
        value = None
    return http.JsonResponse({'value': value})


@openapi(schema={
    "post": {
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "rangestart": {"type": "string", "description": "Start value of the range"},
                            "rangeend": {"type": "string", "description": "End value of the range"},
                            "tablename": {"type": "string", "description": "Table being used (E.g. CollectionObject)"},
                            "fieldname": {"type": "string", "description": "Field name being numbered"},
                            "formattername": {"type": "string", "description": "UIFormatter name for field"},
                            "skipstartnumber": {"type": "boolean", "description": "If true, omit the start value from returned list"}
                        },
                        "required": ["rangestart", "rangeend", "tablename", "fieldname", "formattername"]
                    }
                }
            }
        },
        "responses": {
            "200": {
                "description": "List of generated values, along with information about existing numbers and an error message, if any.",
                "content": {
                    "application/json": {
                        "schema": {
                            "type": "object",
                            "properties": {
                                "values": {"type": "array", "items": {"type": "string"}},
                                "existing": {"type": "array", "items": {"type": "string"}},
                                "error": {"type": "string"}
                            },
                            "required": ["values"]
                        }
                    }
                }
            },
        }
    }
})
@login_maybe_required
@require_POST
def series_autonumber_range(request: http.HttpRequest):
    """
    Returns a list of autonumbered values given a range.
    Used for series data entry on Collection Objects.
    """
    request_data: dict = json.loads(request.body)
    range_start = request_data.get('rangestart')
    range_end = request_data.get('rangeend')
    table_name = request_data.get('tablename')
    field_name = request_data.get('fieldname', '').lower()
    formatter_name = request_data.get('formattername')
    
    definition = _field_formatter(request, formatter_name)
    if definition is None:
        return http.HttpResponseBadRequest('Unknown formatter.')
    try:
        formatter, start = definition.parse_input(range_start, allow_manual=False)
        canonicalized_range_start = formatter.canonicalize(start)
    except FormatMismatch:
        return http.HttpResponseBadRequest('Range start does not match format.')
    if formatter.needs_autonumber(start):
        return http.HttpResponseBadRequest('Range start does not match format.')
    try:
        end_formatter, end = definition.parse_input(range_end, allow_manual=False)
        canonicalized_range_end = end_formatter.canonicalize(end)
    except FormatMismatch:
        return http.HttpResponseBadRequest('Range end does not match format.')
    if end_formatter.fields != formatter.fields or formatter.needs_autonumber(end):
        return http.HttpResponseBadRequest('Range end does not match format.')

    if canonicalized_range_end <= canonicalized_range_start:
        return http.HttpResponseBadRequest(f'Range end must be greater than range start.')

    table = get_model(table_name)
    if table is None:
        return http.HttpResponseBadRequest('Unknown table.')
    try:
        field = table._meta.get_field(field_name)
    except FieldDoesNotExist:
        return http.HttpResponseBadRequest('Unknown field.')
    if not isinstance(field, (CharField, TextField)):
        return http.HttpResponseBadRequest('Invalid field.')
    check_table_permissions(request.specify_collection, request.specify_user_agent, table, 'read')
    check_field_permissions(request.specify_collection, request.specify_user_agent, table, [field_name], 'read')

    try:
        # Repeatedly autonumber until the end is reached.
        limit = 500
        values = [canonicalized_range_start]
        current_value = values[0]
        if request_data.get('skipstartnumber'):
            # The first value can be optionally excluded/skipped.
            # Needed since series entry currently relies on the first record being saved first.
            values = []
        while current_value < canonicalized_range_end:
            next_value = ''.join(formatter.fill_vals_after(current_value))
            if not current_value < next_value <= canonicalized_range_end:
                return http.HttpResponseBadRequest('Range end cannot be reached by this sequence.')
            current_value = next_value
            values.append(current_value)
            if len(values) >= limit:
                return http.JsonResponse({
                    'values': [],
                    'error': 'LimitExceeded',
                })
        
        # Check if any existing records use the values.
        # Not garanteed to be accurate at the time of saving, just serves as a warning for the frontend.
        existing_records = table.objects.filter(**{f'{field_name}__in': values, 'collection': request.specify_collection})
        existing_values = list(existing_records.values_list(field_name, flat=True))

        if len(existing_values) > 0:
            return http.JsonResponse({
                'values': values,
                'existing': existing_values,
                'error': 'ExistingNumbers',
            })

        return http.JsonResponse({
            'values': values,
        })
    except Exception as e:
        return http.JsonResponse({'error': 'An internal server error occurred.'}, status=500)
