"""
Implements the express search mechanism
"""

import logging
from functools import reduce
from xml.etree import ElementTree

from django import forms
from django.http import HttpResponse, HttpResponseBadRequest, HttpResponseForbidden, JsonResponse
from django.shortcuts import get_object_or_404
from sqlalchemy.sql.expression import or_, and_

from specifyweb.middleware.general import require_GET
from .search_terms import parse_search_str
from specifyweb.backend.context.app_resource import get_app_resource
from specifyweb.backend.permissions.permissions import (
    CollectionAccessPT, check_permission_targets, check_table_permissions, table_permissions_checker,
)
from specifyweb.specify.api.crud import get_model_or_404
from specifyweb.specify.api.serializers import _obj_to_data, toJson
from specifyweb.specify.models import (
    datamodel, Collection, Collectionreltype, Taxon, Taxontreedef, Taxontreedefitem,
)
from specifyweb.specify.views import login_maybe_required
from specifyweb.backend.stored_queries import models
from specifyweb.backend.stored_queries.execution import DefaultQueryFormatterProps, filter_by_collection
from specifyweb.backend.stored_queries.format import ObjectFormatter
from specifyweb.backend.stored_queries.queryfield import QueryField
from specifyweb.backend.stored_queries.queryfieldspec import QueryFieldSpec, SPECIFY_USER_PASSWORD_FIELD

logger = logging.getLogger(__name__)


def _remove_blank_entries(config, path, entry_tag, identifier_tag):
    for parent in config.findall(path):
        for entry in parent.findall(entry_tag):
            if not entry.findtext(identifier_tag, '').strip():
                parent.remove(entry)


def get_express_search_config(collection, user):
    resource, _, __ = get_app_resource(collection, user, 'ExpressSearchConfig')
    config = ElementTree.XML(resource)
    _remove_blank_entries(config, 'tables', 'searchtable', 'tableName')
    _remove_blank_entries(config, 'tables/searchtable/searchFields', 'searchfield', 'fieldName')
    _remove_blank_entries(config, 'tables/searchtable/displayFields', 'displayfield', 'fieldName')
    _remove_blank_entries(config, 'relatedQueries', 'relatedquery', 'id')
    return config


def build_primary_query(session, searchtable, terms, collection, user, as_scalar=False):
    from specifyweb.backend.stored_queries.query_construct_model import QueryConstruct

    table = datamodel.get_table_strict(searchtable.find('tableName').text)
    check_table_permissions(collection, user, table, "read")

    model = getattr(models, table.name)
    id_field = getattr(model, table.idFieldName)

    fields = [table.get_field(fn.text)
              for fn in searchtable.findall('.//searchfield/fieldName')]

    query = QueryConstruct(
        collection=collection,
        objectformatter=ObjectFormatter(collection, user, False, props=DefaultQueryFormatterProps()),
        query=session.query(id_field),
        base_table=table
    )

    if not as_scalar:
        for fn in searchtable.findall('.//displayfield/fieldName'):
            fieldspec = QueryFieldSpec.from_path((table.name, fn.text))
            query, orm_field, _ = fieldspec.add_to_query(query, formatter=None, op_num=None, negate=False)
            if orm_field is not None:
                display_field = QueryField(
                    fieldspec=fieldspec,
                    op_num=0,
                    value=None,
                    negate=False,
                    display=True,
                    format_name=None,
                    sort_type=0,
                    strict=False,
                )
                query = query.add_columns(query.objectformatter.fieldformat(display_field, orm_field))

    filters = [fltr for fltr in [
                t.create_filter(table, f) for f in fields for t in terms]
               if fltr is not None]

    if len(filters) > 0:
        reduced = reduce(or_, filters)
        query = query.filter(reduced)
        query = filter_by_collection(model, query, collection)
        return query.query.as_scalar() if as_scalar else query.query.order_by(id_field)

    logger.info("no filters for query. model: %s fields: %s terms: %s", table, fields, terms)
    return None

def make_fieldspecs(searchtable):
    tablename = searchtable.find('tableName').text

    return [QueryFieldSpec.from_path((tablename, fieldname.text))
            for fieldname in searchtable.findall('.//displayfield/fieldName')]


def run_primary_search(session, searchtable, terms, collection, user, limit, offset):
    query = build_primary_query(session, searchtable, terms, collection, user)

    if query is not None:
        total_count = query.count()
        results = list(query.limit(limit).offset(offset))
    else:
        total_count = 0
        results = []

    return { searchtable.find('tableName').text : {
        'totalCount': total_count,
        'results': results,
        'displayOrder': int( searchtable.find('displayOrder').text ),
        'fieldSpecs': [
            {
                'stringId': f.to_stringid(),
                'isRelationship': f.is_relationship(),
            }
            for f in make_fieldspecs(searchtable)
        ]
        }}

class SearchForm(forms.Form):
    q = forms.CharField()
    name = forms.CharField(required=False)
    limit = forms.IntegerField(required=False)
    offset = forms.IntegerField(required=False)

    def clean_limit(self):
        limit = self.cleaned_data['limit']
        return 20 if limit is None else limit

    def clean_offset(self):
        offset = self.cleaned_data['offset']
        return 0 if offset is None else offset

@require_GET
@login_maybe_required
def search(request):
    """Performs an express search and returns the results.
    Based on the GET parameters:
    'q' = the query string (required)
    'name' = restrict to the table 'name'
    'limit' = number of results to return
    'offest' = offset into results
    """
    form = SearchForm(request.GET)
    if not form.is_valid():
        return HttpResponseBadRequest(toJson(form.errors), content_type='application/json')
    logger.debug("parameters: %s", form.cleaned_data)

    collection = request.specify_collection
    user = request.specify_user
    express_search_config = get_express_search_config(collection, request.specify_user)
    terms = parse_search_str(collection, form.cleaned_data['q'])
    specific_table = form.cleaned_data['name'].lower()
    limit = form.cleaned_data['limit']
    offset = form.cleaned_data['offset']

    with models.session_context() as session:
        results = [run_primary_search(session, searchtable, terms, collection, user, limit, offset)
                   for searchtable in express_search_config.findall('tables/searchtable')
                   if specific_table == "" or searchtable.find('tableName').text.lower() == specific_table]

        result = {k: v for r in results for (k,v) in list(r.items())}
        return HttpResponse(toJson(result), content_type='application/json')

class RelatedSearchForm(SearchForm):
    name = forms.CharField(required=True)

@require_GET
@login_maybe_required
def related_search(request):
    """Performs an express search "related query" and returns the results. """
    from . import related_searches
    form = RelatedSearchForm(request.GET)
    if not form.is_valid():
        return HttpResponseBadRequest(toJson(form.errors), content_type='application/json')
    logger.debug("parameters: %s", form.cleaned_data)

    related_search = getattr(related_searches, form.cleaned_data['name'])

    config = get_express_search_config(request.specify_collection, request.specify_user)
    terms = parse_search_str(request.specify_collection, form.cleaned_data['q'])

    with models.session_context() as session:
        result = related_search.execute(session, config, terms,
                                        collection=request.specify_collection,
                                        user=request.specify_user,
                                        offset=form.cleaned_data['offset'],
                                        limit=form.cleaned_data['limit'])

        return HttpResponse(toJson(result), content_type='application/json')

@require_GET
@login_maybe_required
def querycbx_search(request, modelname):
    """Executes a querycbx search for table <modelname>. """
    specify_model = get_model_or_404(modelname)
    table = specify_model.specify_model
    collection = request.specify_collection
    host_lookup = 'hosttaxonrelationship' in request.GET
    if host_lookup:
        # The relationship scopes the taxonomy only. Permissions stay in the
        # active collection and the lookup returns names, never full records.
        if specify_model is not Taxon or collection is None:
            return HttpResponseForbidden()
        checker = table_permissions_checker(collection, request.specify_user, 'read')
        for required in (Taxon, Taxontreedef, Taxontreedefitem, Collectionreltype):
            checker(required)
        try:
            relation_id = int(request.GET['hosttaxonrelationship'])
            target_id = int(request.GET.get('forcecollection', ''))
            limit = min(100, max(1, int(request.GET.get('limit', 100))))
            offset = max(0, int(request.GET.get('offset', 0)))
        except ValueError:
            return HttpResponseBadRequest('Invalid host taxon lookup.')
        relation = Collectionreltype.objects.filter(
            pk=relation_id, leftsidecollection=collection, rightsidecollection_id=target_id,
        ).select_related('rightsidecollection').first()
        if relation is None:
            return HttpResponseForbidden()
        collection = relation.rightsidecollection
    else:
        if 'forcecollection' in request.GET:
            try:
                collection_id = int(request.GET['forcecollection'])
            except ValueError:
                return HttpResponseBadRequest('Invalid collection.')
            check_permission_targets(collection_id, request.specify_user.id, [CollectionAccessPT.access])
            collection = get_object_or_404(Collection, pk=collection_id)
        checker = table_permissions_checker(collection, request.specify_user, 'read')
        checker(table)

    model = getattr(models, table.name)
    filters = []
    for name, value in request.GET.items():
        if name in ('limit', 'offset', 'forcecollection', 'hosttaxonrelationship'):
            continue
        if host_lookup and name == 'id':
            try:
                filters.append(model._id == int(value))
            except ValueError:
                return HttpResponseBadRequest('Invalid host taxon ID.')
            continue
        if host_lookup and name.lower() not in ('name', 'fullname', 'commonname'):
            return HttpResponseBadRequest('Invalid host taxon field.')
        field = table.get_field(name)
        if field is None or field is SPECIFY_USER_PASSWORD_FIELD:
            return HttpResponseBadRequest('This field is unavailable in searches.')

        filters_for_field = []
        terms = parse_search_str(collection, value)
        logger.debug("found terms: %s for %s", terms, field)
        for term in terms:
            filter_for_term = term.create_filter(table, field)
            if filter_for_term is not None:
                filters_for_field.append(filter_for_term)

        logger.debug("filtering %s with %s", field, filters_for_field)
        if len(filters_for_field) > 0:
            filters.append(reduce(or_, filters_for_field))

    if len(filters) > 0:
        with models.session_context() as session:
            combined = reduce(and_, filters)
            if host_lookup:
                query = session.query(model._id, model.name, model.fullName, model.commonName).filter(combined)
                query = filter_by_collection(model, query, collection).order_by(model.fullName, model._id)
                return JsonResponse([
                    dict(id=pk, name=name, fullname=full, commonname=common)
                    for pk, name, full, common in query.offset(offset).limit(limit)
                ], safe=False)
            query = session.query(getattr(model, table.idFieldName)).filter(combined)
            query = filter_by_collection(model, query, collection).limit(100)
            ids = [id for (id,) in query]
    else:
        ids = []

    qs = specify_model.objects.filter(id__in=ids)
    results = [_obj_to_data(obj, checker) for obj in qs]
    return HttpResponse(toJson(results), content_type='application/json')
