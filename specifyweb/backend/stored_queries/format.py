from __future__ import annotations

import logging
import re
from django.utils.translation import gettext as _text

from xml.etree import ElementTree
from xml.etree.ElementTree import Element
from xml.sax.saxutils import quoteattr

from specifyweb.backend.stored_queries.utils import ensure_string_type_if_null
from specifyweb.specify.api.utils import get_picklists
from sqlalchemy import Table as SQLTable, inspect, case, type_coerce, and_, or_
from sqlalchemy.orm import aliased, Query
from sqlalchemy.sql.expression import func, cast, literal, Label
from sqlalchemy.sql.functions import concat
from sqlalchemy.orm.attributes import InstrumentedAttribute
from sqlalchemy.sql.elements import Extract
from sqlalchemy.exc import InvalidRequestError
from sqlalchemy import types

import specifyweb.backend.context.app_resource as app_resource

from specifyweb.specify.utils.agent_types import agent_types
from specifyweb.specify.models import datamodel, Splocalecontainer

from specifyweb.specify.datamodel import Field, Relationship, Table

from . import models
from .build_models import get_many_to_many_join_info
from .group_concat import group_concat
from .blank_nulls import blank_nulls
from .query_construct_model import QueryConstruct
from .queryfieldspec import QueryFieldSpec
from .attachment_urls import (
    ATTACHMENT_URL_AGGREGATOR, AttachmentURLAggregateType,
    asset_url_config, attachment_link_relationship, attachment_url_expression,
)
from typing import NamedTuple, TYPE_CHECKING

if TYPE_CHECKING:
    from specifyweb.backend.stored_queries.queryfield import QueryField

logger = logging.getLogger(__name__)

CollectionObject_model = datamodel.get_table('CollectionObject')
Agent_model = datamodel.get_table('Agent')
Spauditlog_model = datamodel.get_table('SpAuditLog')

class ObjectFormatterProps(NamedTuple):
    format_agent_type: bool = False
    format_picklist: bool = False
    format_types: bool = True
    numeric_catalog_number: bool = True
    # format_expr determines if make_expr should call _fieldformat, like in versions before 7.10.2.
    # Batch edit expects it to be false to correctly handle some edge cases.
    format_expr: bool = False

class ObjectFormatter:
    def __init__(self, collection, user, replace_nulls, props: ObjectFormatterProps = ObjectFormatterProps(),
                 resolve_attachment_locations=False, attachment_url_warnings=None):

        formattersXML, _, __ = app_resource.get_app_resource(collection, user, 'DataObjFormatters')
        self.formattersDom = ElementTree.fromstring(formattersXML)
        self.date_format = get_date_format()
        self.date_format_year = MYSQL_TO_YEAR.get(self.date_format)
        self.date_format_month = MYSQL_TO_MONTH.get(self.date_format)
        self.collection = collection
        self.replace_nulls = replace_nulls
        self.aggregator_count = 0
        self.format_agent_type = props.format_agent_type
        self.format_picklist = props.format_picklist
        self.format_types = props.format_types
        self.numeric_catalog_number = props.numeric_catalog_number
        self.format_expr = props.format_expr
        self.resolve_attachment_locations = resolve_attachment_locations
        self.attachment_url_warnings = attachment_url_warnings

    def getFormatterDef(self, specify_model: Table, formatter_name) -> Element | None:

        # These functions don't belong here.
        # REFACTOR: define them outside. This code design is very bad for test writing (and code quality)
        def lookup(attr: str, val: str) -> Element | None:
            return self.formattersDom.find(
                f'format[@{attr}={quoteattr(val)}]')

        def lookup_default(attr: str, val: str) -> Element | None:
            elements = self.formattersDom.findall(f'format[@{attr}={quoteattr(val)}]')
            for element in elements:
                if element.get('default') == 'true':
                    return element
            return None
        
        def lookup_name(name: str) -> Element | None:
            elements = self.formattersDom.findall('format[@name=%s]' % quoteattr(name))
            for element in elements:
                if element.get('class') == specify_model.classname:
                    return element
            return None

        def getFormatterFromSchema() -> Element:
            containers = Splocalecontainer.objects.filter(
                name=specify_model.name.lower(),
                schematype=0,
                discipline=self.collection.discipline,
            ).order_by('-timestampmodified', '-id')
            container_count = containers.count()
            if container_count == 0:
                return None

            formatter_name = (
                containers.exclude(format__isnull=True)
                .exclude(format='')
                .values_list('format', flat=True)
                .first()
            )
            if container_count > 1:
                logger.warning(
                    "Multiple Splocalecontainer rows found for %s in discipline %s using formatter %r",
                    specify_model.name.lower(),
                    self.collection.discipline_id,
                    formatter_name,
                )

            if formatter_name:
                return lookup_name(formatter_name)
            else:
                return None

        result = None
        if formatter_name:
            result = lookup_name(formatter_name)

        if result is not None:
            return result

        result = lookup_default('class', specify_model.classname)
        if result is not None:
            return result

        result = getFormatterFromSchema()
        if result is not None:
            return result

        result = lookup('class', specify_model.classname)
        if result is not None:
            return result
        
        logger.warning("no dataobjformatter for %s", specify_model.classname)
        return None

    def hasFormatterDef(self, specify_model: Table, formatter_name) -> bool:
        if formatter_name is None:
            return False
        elements = self.formattersDom.findall('format[@name=%s]' % quoteattr(formatter_name))
        for element in elements:
            if element.get('class') == specify_model.classname:
                return True
        return False

    def getAggregatorDef(self, specify_model: Table, aggregator_name) -> Element | None:
        def lookup(attr: str, val: str) -> Element | None:
            return self.formattersDom.find(f'aggregators/aggregator[@{attr}={quoteattr(val)}]')

        def lookup_default(attr: str, val: str) -> Element | None:
            elements = self.formattersDom.findall(f'aggregators/aggregator[@{attr}={quoteattr(val)}]')
            for element in elements:
                if element.get('default') == 'true':
                    return element
            return None

        result = None
        if aggregator_name:
            result = lookup('name', aggregator_name)
        return result if result is not None else lookup_default('class', specify_model.classname)

    def pseudo_sprintf(self, format, expr):
        """Handle format attribute of fields in data object formatter definitions.

        expr - the expression giving the field to be formatted.

        format - an sprintf style format string. In Specify 6 this is
        given to the java.util.Formatter.format method with the value
        of expr as the sole argument. So, it seems the format sting
        should have only one substitution directive. Only going to
        handle '%s' and '%d' for now.
        """
        if '%s' in format:
            before, after = format.split('%s')
            formatted = concat(before, expr, after)
            return (
                case(
                    (expr.startswith(before, autoescape=True), expr),
                    else_=formatted,
                )
                if before and not after
                else formatted
            )
        elif '%d' in format:
            before, after = format.split('%d')
            return concat(before, expr, after)
        else:
            return format

    def make_expr(self,
                  query: QueryConstruct,
                  path,
                  fieldNodeAttrib,
                  orm_table,
                  specify_model,
                  previous_tables=None,
                  do_blank_null = True,
                  apply_sep = True,
                  ) -> tuple[
        QueryConstruct, blank_nulls, QueryFieldSpec]:
        if path is None:
            # A field without a mapped field is static text. The editor uses
            # ``sep`` for these entries so that the text is retained when
            # neighbouring fields are null.
            static_text = fieldNodeAttrib.get('format', fieldNodeAttrib.get('sep', ''))
            return query, blank_nulls(literal(static_text)), None

        path = path.split('.')
        path = [inspect(orm_table).class_.__name__, *path]
        formatter_field_spec = QueryFieldSpec.from_path(path)
        formatter = fieldNodeAttrib.get('formatter', None)
        aggregator = fieldNodeAttrib.get('aggregator', None)
        next_table_name = formatter_field_spec.table.name

        # preserve sql table alias
        formatter_field_spec = formatter_field_spec._replace(root_sql_table=orm_table)

        if formatter_field_spec.is_relationship():
            if previous_tables is not None and next_table_name in [table_name for table_name, _ in previous_tables]:
                return query, literal(_text('')), formatter_field_spec

            new_query, new_expr, _, __ = formatter_field_spec.add_spec_to_query(
                query,
                formatter,
                aggregator, previous_tables)

            raw_expr = new_expr
        else:
            new_query, table, model, specify_field = query.build_join(
                specify_model, orm_table, formatter_field_spec.join_path)
            new_expr = getattr(table, specify_field.name)
            raw_expr = new_expr

            # Apply field-level formatting, which may include numeric cast
            if self.format_expr:
                new_expr = self._fieldformat(
                    formatter_field_spec.table,
                    formatter_field_spec.get_field(),
                    new_expr
                )

        # Helper function to apply only string-ish transforms with no numeric casts
        def apply_stringish(expr):
            e = expr

            if fieldNodeAttrib.get('trimzeros') == 'true':
                e = cast(e, types.String())
                trimmed = e

                # remove leading zeros
                trimmed = func.regexp_replace(trimmed, r'^(-?)0+([0-9])', r'\1\2')

                # remove trailing zeros after decimal
                trimmed = func.regexp_replace(trimmed, r'(\.[0-9]*?)0+$', r'\1')

                # remove trailing decimal point
                trimmed = func.regexp_replace(trimmed, r'\.$', '')

                e = case((e.op('REGEXP')(r'^-?[0-9]+(\.[0-9]+)?$'), trimmed), else_=e)

            fmt = fieldNodeAttrib.get('format')
            if fmt is not None:
                # An empty value must not become a non-empty pattern such as
                # "[]" before the separator is considered.
                value = (
                    func.nullif(cast(e, types.String()), '')
                    if '%s' in fmt or '%d' in fmt
                    else e
                )
                e = self.pseudo_sprintf(fmt, value)

            sep = fieldNodeAttrib.get('sep')
            if sep is not None and apply_sep:
                # Cast before NULLIF so numeric zero remains a value.
                e = concat(sep, func.nullif(cast(e, types.String()), ''))

            return e

        stringish_expr = apply_stringish(raw_expr)
        formatted_expr = apply_stringish(new_expr)

        if do_blank_null:
            sf = formatter_field_spec.get_field()
            is_catalog_num = (
                sf is not None
                and sf is CollectionObject_model.get_field('catalogNumber')
            )
            if (
                is_catalog_num
                and self.numeric_catalog_number
                and all_numeric_catnum_formats(self.collection)
            ):
                return new_query, blank_nulls(stringish_expr), formatter_field_spec

            return new_query, blank_nulls(formatted_expr), formatter_field_spec

        return new_query, formatted_expr, formatter_field_spec

    def objformat(self, query: QueryConstruct, orm_table: SQLTable,
                  formatter_name, cycle_detector=[]) -> tuple[QueryConstruct, blank_nulls]:
        logger.info('formatting %s using %s', orm_table, formatter_name)
        specify_model = datamodel.get_table(inspect(orm_table).class_.__name__,
                                            strict=True)
        formatterNode = self.getFormatterDef(specify_model, formatter_name)
        if formatterNode is None:
            logger.warn("no dataobjformatter for %s", specify_model)
            return query, literal(_text("<Formatter not defined.>"))
        logger.debug("using dataobjformatter: %s",
                     ElementTree.tostring(formatterNode))


        cycle_with_self = [*cycle_detector, (inspect(orm_table).class_.__name__, 'formatting')] if (
                cycle_detector is not None) else None

        def make_case(query: QueryConstruct, caseNode: Element) -> tuple[
            QueryConstruct, str | None, blank_nulls]:
            field_exprs = []
            field_values = []
            for node in caseNode.findall('field'):
                query, expr, _ = self.make_expr(
                    query, node.text, node.attrib, orm_table, specify_model,
                    cycle_with_self, apply_sep=False
                )
                if node.text is not None and 'sep' in node.attrib:
                    # A separator belongs between populated fields. A static
                    # field uses sep as its literal value instead.
                    if field_values:
                        has_value = and_(
                            func.char_length(cast(expr, types.String())) > 0,
                            or_(*(
                                func.char_length(cast(value, types.String())) > 0
                                for value in field_values
                            )),
                        )
                        expr_with_sep = case(
                            (has_value, concat(node.attrib['sep'], expr)),
                            else_=expr,
                        )
                    else:
                        expr_with_sep = case(
                            (func.char_length(cast(expr, types.String())) > 0,
                             concat(node.attrib['sep'], expr)),
                            else_=expr,
                        )
                else:
                    expr_with_sep = expr
                field_values.append(expr)
                field_exprs.append(expr_with_sep)
            if field_exprs:
                if len(field_exprs) > 1:
                    expr = concat(*field_exprs)
                else:    
                    expr = field_exprs[0]
            else:
                expr = None
            return query, caseNode.attrib.get('value', None), expr

        switchNode = formatterNode.find('switch')
        single = switchNode.attrib.get('single', 'true') == 'true'
        cases = []
        for caseNode in switchNode.findall('fields'):
            query, value, expr = make_case(query, caseNode)
            cases.append((value, expr))

        if not cases:
            logger.warn(
                "dataobjformatter for %s contains switch clause no fields",
                specify_model)
            return query, literal(_text("<Formatter not defined.>"))

        if single:
            value, expr = cases[0]
        else:
            query, formatted, switch_field_spec = self.make_expr(query, switchNode.attrib['field'], {}, orm_table, specify_model)
            def case_value_convert(value): return value == 'true' if switch_field_spec.get_field().type == 'java.lang.Boolean' else value
            default = next((expr for value, expr in cases if value is None), None)
            cases = [
                (case_value_convert(value), expr)
                for value, expr in cases
                if value is not None
            ]
            expr = (
                case(*cases, value=formatted, else_=default)
                if cases
                else default if default is not None else literal(None)
            )
        return query, blank_nulls(expr)

    def aggregate(self, query: QueryConstruct,
                  field: Field | Relationship, rel_table: SQLTable,
                  aggregator_formatter_name,
                  cycle_detector=[], attachment_path=None) -> Label:

        logger.info('aggregating field %s on %s using %s', field, rel_table,
                    aggregator_formatter_name)
        specify_model = datamodel.get_table_strict(field.relatedModelName)
        attachment_table = (
            datamodel.get_table_strict(attachment_path[-2].relatedModelName)
            if attachment_path and len(attachment_path) > 1 else specify_model
        )
        attachment_link = (
            attachment_path[-1] if attachment_path
            else attachment_link_relationship(specify_model)
        )
        aggregate_urls = not cycle_detector and attachment_link is not None and (
            self.resolve_attachment_locations
            or aggregator_formatter_name == ATTACHMENT_URL_AGGREGATOR
        )
        aggregate_model = attachment_table if aggregate_urls else specify_model
        aggregatorNode = self.getAggregatorDef(
            aggregate_model,
            None if aggregate_urls and aggregator_formatter_name == ATTACHMENT_URL_AGGREGATOR
            else aggregator_formatter_name,
        )
        cycle_with_self = [*cycle_detector, (field.relatedModelName, 'aggregating')] if (
                cycle_detector is not None) else None
        if aggregatorNode is None and not aggregate_urls:
            logger.warning("aggregator is not defined")
            return literal(_text("<Aggregator not defined.>"))
        if aggregatorNode is not None:
            logger.debug("using aggregator: %s",
                         ElementTree.tostring(aggregatorNode))
        formatter_name = aggregator_formatter_name
        if aggregatorNode is not None and not self.hasFormatterDef(aggregate_model, aggregator_formatter_name):
            formatter_name = aggregatorNode.attrib.get('format', None)
        separator = aggregatorNode.attrib.get('separator', '; ') if aggregatorNode is not None else '; '
        order_by = aggregatorNode.attrib.get('orderfieldname', '') if aggregatorNode is not None else ''
        if not order_by and aggregate_urls and aggregate_model.get_field('ordinal'):
            order_by = 'ordinal'
        limit = aggregatorNode.attrib.get('count', '') if aggregatorNode is not None and not aggregate_urls else ''
        limit = None if limit == '' or int(limit) == 0 else limit
        orm_table = getattr(models, field.relatedModelName)

        join_info = get_many_to_many_join_info(datamodel, field)
        if join_info is not None:
            secondary_table = models.tables[join_info.table]
            subquery_query = Query([]) \
                .select_from(orm_table) \
                .join(
                    secondary_table,
                    secondary_table.c[join_info.remote_column] == orm_table._id,
                ) \
                .filter(secondary_table.c[join_info.local_column] == rel_table._id) \
                .correlate(rel_table)
        else:
            join_column = list(inspect(
                getattr(orm_table, field.otherSideName)).property.local_columns)[0]
            subquery_query = Query([]) \
                .select_from(orm_table) \
                .filter(join_column == rel_table._id) \
                .correlate(rel_table)

        try:
            from_table_name = query.query.selectable.froms[0].name.lower()
        except AttributeError:
            from_table_name = None
        except InvalidRequestError:
            from_table_name = None
        is_self_join_aggregation = len(query.query.column_descriptions) > 0 and \
            query.query.selectable is not None and \
            query.query.selectable.froms is not None and \
            len(query.query.selectable.froms) > 0 and \
            specify_model.name.lower() == from_table_name
        # is_self_join_aggregation = orm_table.name.lower() == query.query.selectable.froms[0].name.lower()
        aliased_orm_table = aliased(orm_table)

        if is_self_join_aggregation: # Handle self join aggregation
            if field.is_relationship and \
                field.type == 'one-to-many' and \
                field.otherSideName in [fld.name for fld in specify_model.relationships]:
                # Handle self join aggregation in the general case
                join_field = specify_model.get_field(field.otherSideName)
                join_column_str = join_field.column
                join_column = getattr(aliased_orm_table, join_column_str)
                subquery_query = Query([]) \
                    .select_from(aliased_orm_table) \
                    .filter(join_column == rel_table._id) \
                    .correlate(rel_table)
            else:
                is_self_join_aggregation = False

        subquery = QueryConstruct(
            collection=query.collection,
            objectformatter=self,
            query=subquery_query,
            query_user_id=query.query_user_id,
            # This should probably remain the related table of the relationship,
            # though I think this can either be specify_model or
            # query.base_table.
            # Both should theoretically return the same query, though there
            # might be some edge cases with relationships that self-join
            base_table=specify_model,
        )
        subquery_model = aliased_orm_table if is_self_join_aggregation else orm_table
        visibility_filter = subquery.query_visibility_filter(subquery_model, specify_model)
        if visibility_filter is not None:
            subquery = subquery.filter(visibility_filter)

        if aggregate_urls:
            aggregate_orm = subquery_model
            if attachment_path:
                subquery, aggregate_orm, _, _ = subquery.build_join(
                    specify_model, subquery_model, attachment_path[:-1]
                )
            subquery, attachment_model, _, _ = subquery.build_join(
                aggregate_model, aggregate_orm, (attachment_link,)
            )
            asset_config, warning = asset_url_config(query.collection)
            if warning and self.attachment_url_warnings is not None:
                self.attachment_url_warnings.add(warning)
            # Hex keeps URL contents separate from the SQL aggregation delimiter.
            formatted = func.hex(attachment_url_expression(
                attachment_model, asset_config, tagged=True
            ))
        else:
            subquery, formatted = self.objformat(subquery, subquery_model, formatter_name, cycle_with_self)

        if order_by != '':
            subquery, order_by_expr, _ = self.make_expr(
                subquery, order_by, {}, aggregate_orm if aggregate_urls else orm_table,
                aggregate_model, do_blank_null=False,
            )
            order_by_expr = [order_by_expr]
        else:
            order_by_expr = []

        # GROUP_CONCAT skips NULL rows, but not empty strings. A nested
        # formatter can return '' for a related record with no values; leaving
        # it in the group produces separators with nothing between them.
        aggregated = blank_nulls(group_concat(
            func.nullif(formatted, ''), ',' if aggregate_urls else separator, *order_by_expr
        ))

        aggregator_label = f"aggregator_{self.aggregator_count}"
        self.aggregator_count += 1
        result = subquery.query.add_column(aggregated).limit(limit).label(aggregator_label)
        return (
            type_coerce(result, AttachmentURLAggregateType(asset_config, separator))
            if aggregate_urls else result
        )

    def fieldformat(self, query_field: "QueryField",
                    field: blank_nulls) -> blank_nulls:
        field_spec = query_field.fieldspec
        if field_spec.get_field() is not None:
            if field_spec.is_temporal() and field_spec.date_part == "Full Date":
                field = self._dateformat(field_spec.get_field(), field)
            elif field_spec.is_temporal() and field_spec.date_part is not None:
                # Numeric date_part fields are already derived SQL expressions
                pass
            elif field_spec.is_relationship():
                pass
            else:
                field = self._fieldformat(field_spec.table, field_spec.get_field(), field)
        
        return blank_nulls(field) if self.replace_nulls else field

    def _dateformat(self, specify_field, field):
        if specify_field.type == "java.sql.Timestamp":
            return func.date_format(field, "%Y-%m-%dT%H:%i:%s")

        prec_fld = None
        if hasattr(field, 'class_'):
            prec_fld = getattr(field.class_, specify_field.name + 'Precision', None)

        # format_expr = (
        #     case(
        #         [
        #             (prec_fld == 2, self.date_format_month),
        #             (prec_fld == 3, self.date_format_year),
        #         ],
        #         else_=self.date_format,
        #     )
        #     if prec_fld is not None
        #     else self.date_format
        # )
        if prec_fld is not None:
            format_expr = case(
                (prec_fld == 2, literal(self.date_format_month, type_=types.String())),
                (prec_fld == 3, literal(self.date_format_year,  type_=types.String())),
                else_=ensure_string_type_if_null(literal(self.date_format, type_=types.String())),
            )
        else:
            format_expr = literal(self.date_format, type_=types.String())

        return func.date_format(field, format_expr)

    def _fieldformat(self, table: Table, specify_field: Field,
                     field: InstrumentedAttribute | Extract):
        if (
            self.format_types
            and specify_field.is_temporal()
            and isinstance(field, InstrumentedAttribute)
        ):
            return self._dateformat(specify_field, field)
        
        if self.format_agent_type and specify_field is Agent_model.get_field("agenttype"):
            # cases = [(field == _id, name) for (_id, name) in enumerate(agent_types)]
            # _case = case(cases)
            cases = [(field == _id, ensure_string_type_if_null(literal(name, type_=types.String()))) for (_id, name) in enumerate(agent_types)]
            _case = case(cases, else_=ensure_string_type_if_null(literal('', type_=types.String())))
            return blank_nulls(_case) if self.replace_nulls else _case
        
        if self.format_picklist:
            picklists, _ = get_picklists(self.collection, table.table, specify_field.name)
            if picklists:
                # cases = [(field == item.value, item.title) for item in picklists[0].picklistitems.all()]
                # _case = case(cases, else_=field)
                items = list(picklists[0].picklistitems.all())
                if not items:
                    expr = cast(field, types.String())
                    return blank_nulls(expr) if self.replace_nulls else expr
        
                cases = [
                    (field == item.value, ensure_string_type_if_null(literal(item.title or "")))
                    for item in items
                ]
                _case = case(cases, else_=cast(field, types.String()))
                _case = type_coerce(_case, types.String())
                
                return blank_nulls(_case) if self.replace_nulls else _case
        
        if self.format_types and specify_field.type == "java.lang.Boolean":
            return field != 0

        if self.format_types and specify_field.type in ("java.lang.Integer", "java.lang.Short"):
            return field
        
        if self.numeric_catalog_number and specify_field is CollectionObject_model.get_field('catalogNumber') \
                and all_numeric_catnum_formats(self.collection):
            # Cast to Numeric only if the value is numeric to avoid casting strings like 'F-235694' to 0
            # While the frontend can format the catalogNumber if needed,
            # processes like reports, labels, and query exports generally
            # expect the catalogNumber to be numeric if possible.
            # See https://github.com/specify/specify7/issues/6464
            return case(
                [(field.op('REGEXP')(r'^-?[0-9]+(\.[0-9]+)?$'), cast(field, types.Numeric(65)))],
                else_=field
            )

        if self.format_types and specify_field.type == 'json' and isinstance(field.comparator.type, types.JSON):
            return cast(field, types.Text)

        return field


def get_date_format() -> str:
    from specifyweb.backend.context.remote_prefs import get_remote_pref

    source_date_format = get_remote_pref('ui.formatting.scrdateformat')
    
    date_format = source_date_format.strip() if source_date_format is not None else 'yyyy-MM-dd'
    mysql_date_format = LDLM_TO_MYSQL.get(date_format, "%Y-%m-%d")
    logger.debug("dateformat = %s = %s", date_format, mysql_date_format)
    return mysql_date_format

def all_numeric_catnum_formats(collection) -> bool:
    return (collection.catalognumformatname == 'CatalogNumberNumeric' and
            all(cot.catalognumberformatname is None or cot.catalognumberformatname == 'CatalogNumberNumeric'
                for cot in collection.cotypes.all()))

MYSQL_TO_YEAR = {
    "%m %d %y": "%y",
    "%m %d %Y": "%Y",
    "%m-%d-%y": "%y",
    "%m-%d-%Y": "%Y",
    "%m.%d.%y": "%y",
    "%m.%d.%Y": "%Y",
    "%m/%d/%y": "%y",
    "%m/%d/%Y": "%Y",
    "%d %m %y": "%y",
    "%d %m %Y": "%Y",
    "%d %b %Y": "%Y",
    "%d-%m-%y": "%y",
    "%d-%m-%Y": "%Y",
    "%d-%b-%Y": "%Y",
    "%d.%m.%y": "%y",
    "%d.%m.%Y": "%Y",
    "%d.%b.%Y": "%Y",
    "%d/%m/%y": "%y",
    "%d/%m/%Y": "%Y",
    "%d/%b/%Y": "%Y",
    "%Y %m %d": "%Y",
    "%Y-%m-%d": "%Y",
    "%Y.%m.%d": "%Y",
    "%Y/%m/%d": "%Y",
}

MYSQL_TO_MONTH = {
    "%m %d %y": "%m %y",
    "%m %d %Y": "%m %Y",
    "%m-%d-%y": "%m-%y",
    "%m-%d-%Y": "%m-%Y",
    "%m.%d.%y": "%m.%y",
    "%m.%d.%Y": "%m.%Y",
    "%m/%d/%y": "%m/%y",
    "%m/%d/%Y": "%m/%Y",
    "%d %m %y": "%m %y",
    "%d %m %Y": "%m %Y",
    "%d %b %Y": "%b %Y",
    "%d-%m-%y": "%m-%y",
    "%d-%m-%Y": "%m-%Y",
    "%d-%b-%Y": "%b-%Y",
    "%d.%m.%y": "%m.%y",
    "%d.%m.%Y": "%m.%Y",
    "%d.%b.%Y": "%b.%Y",
    "%d/%m/%y": "%m/%y",
    "%d/%m/%Y": "%m/%Y",
    "%d/%b/%Y": "%b/%Y",
    "%Y %m %d": "%Y %m",
    "%Y-%m-%d": "%Y-%m",
    "%Y.%m.%d": "%Y.%m",
    "%Y/%m/%d": "%Y/%m",
}

LDLM_TO_MYSQL = {
    "MM dd yy": "%m %d %y",
    "MM dd yyyy": "%m %d %Y",
    "MM-dd-yy": "%m-%d-%y",
    "MM-dd-yyyy": "%m-%d-%Y",
    "MM.dd.yy": "%m.%d.%y",
    "MM.dd.yyyy": "%m.%d.%Y",
    "MM/dd/yy": "%m/%d/%y",
    "MM/dd/yyyy": "%m/%d/%Y",
    "dd MM yy": "%d %m %y",
    "dd MM yyyy": "%d %m %Y",
    "dd MMM yyyy": "%d %b %Y",
    "dd-MM-yy": "%d-%m-%y",
    "dd-MM-yyyy": "%d-%m-%Y",
    "dd-MMM-yyyy": "%d-%b-%Y",
    "dd.MM.yy": "%d.%m.%y",
    "dd.MM.yyyy": "%d.%m.%Y",
    "dd.MMM.yyyy": "%d.%b.%Y",
    "dd/MM/yy": "%d/%m/%y",
    "dd/MM/yyyy": "%d/%m/%Y",
    "dd/MMM/yyy": "%d/%b/%Y",
    "yyyy MM dd": "%Y %m %d",
    "yyyy-MM-dd": "%Y-%m-%d",
    "yyyy.MM.dd": "%Y.%m.%d",
    "yyyy/MM/dd": "%Y/%m/%d",
}
