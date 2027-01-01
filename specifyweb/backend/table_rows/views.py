from specifyweb.middleware.general import require_http_methods
from specifyweb.specify.api.crud import apply_filters
from specifyweb.specify.api.exceptions import OrderByError
from specifyweb.specify.api.filter_by_col import filter_by_collection
from specifyweb.specify.api.serializers import toJson
from specifyweb.specify.api.validators import RowsForm, has_unfiltered_query_path
from specifyweb.specify.views import login_maybe_required
from django.http import (HttpResponse, HttpResponseBadRequest)
from specifyweb.backend.permissions.permissions import enforce
from django.core.exceptions import FieldError


_has_unfiltered_query_projection = has_unfiltered_query_path
_has_unfiltered_query_filter = has_unfiltered_query_path

@login_maybe_required
@require_http_methods(['GET', 'HEAD'])
def rows(request, model: str) -> HttpResponse:
    enforce(request.specify_collection, request.specify_user_agent, [f'/table/{model.lower()}'], "read")

    form = RowsForm(request.GET)

    if not form.is_valid():
        return HttpResponseBadRequest(toJson(form.errors), content_type='application/json')

    fields = form.cleaned_data['fields'].split(',')
    filter_paths = [
        key for key in request.GET.keys() if key not in form.cleaned_data
    ]
    order_by = form.cleaned_data['orderby']
    if order_by:
        filter_paths.extend(key.removeprefix('-') for key in order_by.split(','))

    # values_list bypasses the normal serializer. Keep password fields out of
    # every row operation, including paths through related users.
    if any('password' in path.lower().split('__') for path in fields + filter_paths):
        return HttpResponseBadRequest('This field is unavailable in table rows.')

    query = apply_filters(request.specify_collection, request.GET, model, form.cleaned_data)
    if model.lower() == 'spquery':
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        query = filter_queries_for_user(query, request.specify_user.id, request.specify_collection.id)
    elif model.lower() == 'spqueryfield':
        from specifyweb.backend.stored_queries.access import filter_queries_for_user
        from specifyweb.specify.models import Spquery

        visible_queries = filter_queries_for_user(
            Spquery.objects.all(), request.specify_user.id, request.specify_collection.id
        )
        query = query.filter(query__in=visible_queries)

    if any(
        _has_unfiltered_query_projection(query.model, field) for field in fields
    ) or any(
        _has_unfiltered_query_filter(query.model, filter_path)
        for filter_path in filter_paths
    ):
        return HttpResponseBadRequest(
            "Query-related projections, filters and ordering must use a query or query-field root with visibility checks."
        )
    try:
        query = query.values_list(*fields).order_by(*fields)
    except FieldError as e:
        return HttpResponseBadRequest(e)
    if form.cleaned_data['domainfilter'] == 'true':
        query = filter_by_collection(query, request.specify_collection)
    if form.cleaned_data['orderby']:
        try:
            query = query.order_by(form.cleaned_data['orderby'])
        except FieldError as e:
            raise OrderByError(e)
    if form.cleaned_data['distinct']:
        query = query.distinct()

    limit = form.cleaned_data['limit']
    offset = form.cleaned_data['offset']
    if limit == 0:
        query = query[offset:]
    else:
        query = query[offset:offset + limit]

    data = list(query)
    return HttpResponse(toJson(data), content_type='application/json')
