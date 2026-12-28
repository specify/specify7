from __future__ import annotations

import csv
import json
import logging
import os
import re
import traceback

from typing import TYPE_CHECKING, Callable, Literal, NamedTuple, Iterable
import xml.dom.minidom
from collections import namedtuple, defaultdict
from functools import reduce

from django.conf import settings
from django.core.exceptions import BadRequest
from django.db import transaction
from django.utils import timezone
from specifyweb.backend.inheritance.api import DefaultQueryProcessors
from specifyweb.backend.stored_queries.utils import log_sqlalchemy_query
from specifyweb.specify.utils.field_change_info import FieldChangeInfo
from sqlalchemy import sql, orm, func, text
from sqlalchemy.sql.expression import asc, desc, insert, literal

from specifyweb.specify.models_utils.models_by_table_id import get_table_id_by_model_name
from specifyweb.backend.stored_queries.group_concat import group_by_displayed_fields
from specifyweb.backend.trees.utils import get_treedef_scope_filters

from . import models
from .attachment_urls import (
    ATTACHMENT_URL_AGGREGATOR, AttachmentURLAggregateType, AttachmentURLType,
    asset_url_config, attachment_link_relationship, attachment_url_field,
)
from .format import ObjectFormatter, ObjectFormatterProps
from .selection import QuerySelection, apply_selection, parse_selection
from .field_spec_maps import transform_field_specs
from .query_path import tables_in_path
from .web_portal_export import query_to_web_portal_zip as _query_to_web_portal_zip, WebportalQueryResultProcessors
from specifyweb.backend.notifications.models import Message
from specifyweb.backend.permissions.permissions import check_table_permissions
from specifyweb.specify.models import Loan, Loanpreparation, Loanreturnpreparation, Taxontreedef
from specifyweb.backend.workbench.upload.auditlog import auditlog
from specifyweb.backend.stored_queries.group_concat import group_by_displayed_fields
from specifyweb.backend.stored_queries.queryfield import fields_from_json, QUREYFIELD_SORT_T
from specifyweb.backend.stored_queries.query_construct_model import QueryConstruct
from specifyweb.backend.stored_queries.synonomy import synonymize_tree_query
from specifyweb.backend.stored_queries.tree_rank import prepare_tree_ranks, rank_path, path_key, resolve_page
from specifyweb.specify.datamodel import datamodel, is_tree_table
from specifyweb.specify.models_utils.load_datamodel import Table

# This likely isn't entirely needed, but there is little harm in this as
# QueryField is only needed as a type, so in the case there would be a cyclical
# import it would already be handled.
if TYPE_CHECKING:
    from specifyweb.backend.stored_queries.queryfield import QueryField

logger = logging.getLogger(__name__)

SERIES_MAX_ROWS = 10000

class QuerySort:
    SORT_TYPES = [None, asc, desc]

    NONE: Literal[0] = 0
    ASC: Literal[1] = 1
    DESC: Literal[2] = 2

    @staticmethod
    def by_id(sort_id: QUREYFIELD_SORT_T):
        return QuerySort.SORT_TYPES[sort_id]

def DefaultQueryFormatterProps():
    return ObjectFormatterProps(
        format_agent_type=False,
        format_picklist=False,
        format_types=True,
        numeric_catalog_number=True,
        format_expr=True
    )

class BuildQueryProps(NamedTuple):
    recordsetid: int | None = None
    replace_nulls: bool = False
    formatauditobjs: bool = False
    distinct: bool = False
    series: bool = False
    search_synonymy: bool = False
    implicit_or: bool = True
    formatter_props: ObjectFormatterProps = DefaultQueryFormatterProps()
    defer_tree_display: bool = False
    count_only: bool = False
    selection: QuerySelection | None = None
    resolve_attachment_locations: bool = False
    resolve_attachment_urls: bool = True
    attachment_url_warnings: set[str] | None = None


def set_group_concat_max_len(connection):
    """The default limit on MySQL group concat function is quite
    small. This function increases it for the database connection for
    the given session.
    """
    connection.execute("SET group_concat_max_len = 1024 * 1024 * 1024")

def _pick_synonymy_table(query_fields: list[QueryField], base_table):
    if base_table is not None and is_tree_table(base_table):
        return base_table

    for query_field in query_fields:
        if query_field.fieldspec.contains_tree_rank():
            return query_field.fieldspec.table

    for query_field in query_fields:
        if is_tree_table(query_field.fieldspec.table):
            return query_field.fieldspec.table

    return None

def filter_by_collection(model, query, collection):
    """Add predicates to the given query to filter result to items scoped
    to the given collection. The model argument indicates the "base"
    table of the query. E.g. If model was CollectingEvent, this
    function would limit the results to collecting events in the same
    discipline as the given collection since collecting events are
    scoped to the discipline level.
    """
    if (
        model is models.Accession
        and collection.discipline.division.institution.isaccessionsglobal
    ):
        logger.info("not filtering query b/c accessions are global in this database")
        return query

    if model is models.Taxon:
        logger.info("filtering taxon to discipline: %s", collection.discipline.name)
        treedef_ids = Taxontreedef.objects.filter(get_treedef_scope_filters(collection, 'taxon')).values_list('id', flat=True)
        return query.filter(model.TaxonTreeDefID.in_(tuple(treedef_ids)))

    if model is models.TaxonTreeDefItem:
        logger.info("filtering taxon rank to discipline: %s", collection.discipline.name)
        treedef_ids = Taxontreedef.objects.filter(get_treedef_scope_filters(collection, 'taxon')).values_list('id', flat=True)
        return query.filter(model.TaxonTreeDefID.in_(tuple(treedef_ids)))

    if model is models.Geography:
        logger.info("filtering geography to discipline: %s", collection.discipline.name)
        return query.filter(
            model.GeographyTreeDefID == collection.discipline.geographytreedef_id
        )

    if model is models.GeographyTreeDefItem:
        logger.info(
            "filtering geography rank to discipline: %s", collection.discipline.name
        )
        return query.filter(
            model.GeographyTreeDefID == collection.discipline.geographytreedef_id
        )

    if model is models.LithoStrat:
        logger.info(
            "filtering lithostrat to discipline: %s", collection.discipline.name
        )
        return query.filter(
            model.LithoStratTreeDefID == collection.discipline.lithostrattreedef_id
        )

    if model is models.LithoStratTreeDefItem:
        logger.info(
            "filtering lithostrat rank to discipline: %s", collection.discipline.name
        )
        return query.filter(
            model.LithoStratTreeDefID == collection.discipline.lithostrattreedef_id
        )

    if model is models.GeologicTimePeriod:
        logger.info(
            "filtering geologic time period to discipline: %s",
            collection.discipline.name,
        )
        return query.filter(
            model.GeologicTimePeriodTreeDefID
            == collection.discipline.geologictimeperiodtreedef_id
        )

    if model is models.GeologicTimePeriodTreeDefItem:
        logger.info(
            "filtering geologic time period rank to discipline: %s",
            collection.discipline.name,
        )
        return query.filter(
            model.GeologicTimePeriodTreeDefID
            == collection.discipline.geologictimeperiodtreedef_id
        )

    if model is models.TectonicUnit:
        logger.info("filtering tectonic unit to discipline: %s", collection.discipline.name)
        return query.filter(model.TectonicUnitTreeDefID == collection.discipline.tectonicunittreedef_id)

    if model is models.TectonicUnitTreeDefItem:
        logger.info("filtering tectonic unit rank to discipline: %s", collection.discipline.name)
        return query.filter(model.TectonicUnitTreeDefID == collection.discipline.tectonicunittreedef_id)

    if model is models.Storage:
        logger.info(
            "filtering storage to institution: %s",
            collection.discipline.division.institution.name,
        )
        return query.filter(
            model.StorageTreeDefID
            == collection.discipline.division.institution.storagetreedef_id
        )

    if model is models.StorageTreeDefItem:
        logger.info(
            "filtering storage rank to institution: %s",
            collection.discipline.division.institution.name,
        )
        return query.filter(
            model.StorageTreeDefID
            == collection.discipline.division.institution.storagetreedef_id
        )

    if model in (
        models.Agent,
        models.Accession,
        models.RepositoryAgreement,
        models.ExchangeIn,
        models.ExchangeOut,
        models.ConservDescription,
    ):
        return query.filter(model.DivisionID == collection.discipline.division_id)

    for filter_col, scope, scope_name in (
        ("CollectionID", lambda collection: collection, lambda o: o.collectionname),
        (
            "collectionMemberId",
            lambda collection: collection,
            lambda o: o.collectionname,
        ),
        ("DisciplineID", lambda collection: collection.discipline, lambda o: o.name),
        # The below are disabled to match Specify 6 behavior.
        # ('DivisionID'         , lambda collection: collection.discipline.division, lambda o: o.name),
        # ('InstitutionID'      , lambda collection: collection.discipline.division.institution, lambda o: o.name),
    ):

        if hasattr(model, filter_col):
            o = scope(collection)
            logger.info("filtering query by %s: %s", filter_col, scope_name(o))
            return query.filter(getattr(model, filter_col) == o.id)

    logger.warn("query not filtered by scope")
    return query

EphemeralField = namedtuple('EphemeralField', "stringId isRelFld operStart startValue isNot isDisplay sortType formatName isStrict")

# def field_specs_from_json(json_fields):
#     """Given deserialized json data representing an array of SpQueryField
#     records, return an array of QueryField objects that can build the
#     corresponding sqlalchemy query.
#     """
#     def ephemeral_field_from_json(json):
#         return EphemeralField(**{field: json.get(field.lower(), None) for field in EphemeralField._fields})

#     field_specs =  [QueryField.from_spqueryfield(ephemeral_field_from_json(data))
#             for data in sorted(json_fields, key=lambda field: field['position'])]

#     return field_specs

def do_export(spquery, collection, user, filename, exporttype, host):
    """Executes the given deserialized query definition, sending the
    to a file, and creates "export completed" message when finished.

    See query_to_csv for details of the other accepted arguments.
    """
    recordsetid = spquery.get("recordsetid", None)
    selection = parse_selection(spquery.get("selection"))

    distinct = spquery["selectdistinct"]
    tableid = spquery["contexttableid"]

    path = os.path.join(settings.DEPOSITORY_DIR, filename)
    message_type = "query-export-to-csv-complete"
    attachment_url_warnings = set()

    with models.session_context() as session:
        try:
            field_specs = fields_from_json(spquery['fields'])
            if exporttype == 'csv':
                query_to_csv(session, collection, user, tableid, field_specs, path,
                             recordsetid=recordsetid, 
                             captions=spquery['captions'], strip_id=True,
                             distinct=spquery['selectdistinct'], delimiter=spquery['delimiter'], bom=spquery['bom'],
                             selection=selection, search_synonymy=spquery.get("searchsynonymy", False),
                             attachment_url_warnings=attachment_url_warnings)
                message_type = 'query-export-to-csv-complete'
            elif exporttype == 'kml':
                query_to_kml(session, collection, user, tableid, field_specs, path, spquery['captions'], host,
                             recordsetid=recordsetid, strip_id=False, selected_rows=spquery.get('selectedrows', None),
                             selection=selection, search_synonymy=spquery.get("searchsynonymy", False),
                             attachment_url_warnings=attachment_url_warnings)
                message_type = 'query-export-to-kml-complete'
            elif exporttype == 'webportal':
                query_to_web_portal_zip(
                    session,
                    collection,
                    user,
                    tableid,
                    field_specs,
                    path,
                    spquery['captions'],
                    recordsetid=recordsetid,
                    distinct=spquery['selectdistinct'],
                    selection=selection,
                    search_synonymy=spquery.get("searchsynonymy", False),
                    attachment_url_warnings=attachment_url_warnings,
                )
                message_type = 'query-export-to-webportal-complete'
            else:
                # This should never happen because the export type is controlled by the backend, but just in case.
                raise ValueError(f"Unsupported export type: {exporttype}")
        except Exception as e:
            logger.exception(
                "Export failed for %s: collection %s, file %s, type %s",
                user, collection, filename, exporttype,
            )
            tb = traceback.format_exc()
            error_details = {'error': str(e)}
            if tb:
                error_details['traceback'] = tb
            message_type = f'query-export-to-{exporttype}-failed'
            Message.objects.create(user=user, content=json.dumps({
                'type': message_type,
                'file': filename,
                'error': error_details,
            }))
            raise

    Message.objects.create(user=user, content=json.dumps({
        'type': message_type,
        'file': filename,
        **({'attachmentUrlWarning': next(iter(attachment_url_warnings))}
           if attachment_url_warnings else {}),
    }))


def query_to_web_portal_zip(
    session,
    collection,
    user,
    tableid,
    field_specs,
    path,
    captions,
    recordsetid=None,
    distinct=False,
    selection=None,
    search_synonymy=False,
    attachment_url_warnings=None,
):
    query, _ = build_query(
        session=session,
        collection=collection,
        user=user,
        tableid=tableid,
        query_fields=field_specs,
        props=BuildQueryProps(
            recordsetid=recordsetid,
            replace_nulls=True,
            distinct=distinct,
            selection=selection,
            search_synonymy=search_synonymy,
            resolve_attachment_locations=True,
            attachment_url_warnings=attachment_url_warnings,
        )
    )

    processors = [
        *DefaultQueryProcessors(
            tableid=tableid,
            query_fields=field_specs,
            collection=collection,
            user=user
        ),
        *WebportalQueryResultProcessors(query_fields=field_specs)
    ]
    logger.warning(processors)
    return _query_to_web_portal_zip(
        session=session,
        collection=collection,
        user=user,
        tableid=tableid,
        field_specs=field_specs,
        path=path,
        captions=captions,
        query_rows=apply_special_post_query_processing(query=query, processors=processors),
        set_group_concat_max_len_fn=set_group_concat_max_len
    )

# def stored_query_to_csv(query_id, collection, user, path):
#     """Executes a query from the Spquery table with the given id and send
#     the results to a CSV file at path.

#     See query_to_csv for details of the other accepted arguments.
#     """
#     with models.session_context() as session:
#         sp_query = session.query(models.SpQuery).get(query_id)
#         tableid = sp_query.contextTableId

#         field_specs = [
#             QueryField.from_spqueryfield(field)
#             for field in sorted(sp_query.fields, key=lambda field: field.position)
#         ]

#         query_to_csv(
#             session,
#             collection,
#             user,
#             tableid,
#             field_specs,
#             path,
#             distinct=spquery["selectdistinct"],
#         )  # bug?


def query_to_csv(
    session,
    collection,
    user,
    tableid,
    field_specs,
    path,
    recordsetid=None,
    captions=False,
    strip_id=False,
    row_filter=None,
    distinct=False,
    delimiter=",",
    bom=False,
    search_synonymy=False,
    selection=None,
    attachment_url_warnings=None,
):
    """Build a sqlalchemy query using the QueryField objects given by
    field_specs and send the results to a CSV file at the given
    file path.

    See build_query for details of the other accepted arguments.
    """
    set_group_concat_max_len(session.connection())
    query, order_by_exprs = build_query(
        session,
        collection,
        user,
        tableid,
        field_specs,
        BuildQueryProps(recordsetid=recordsetid, replace_nulls=True, distinct=distinct,
                        selection=selection, search_synonymy=search_synonymy,
                        resolve_attachment_locations=True,
                        attachment_url_warnings=attachment_url_warnings),
    )
    query = query.order_by(*order_by_exprs)
    query_rows = apply_special_post_query_processing(
        query=query,
        processors=DefaultQueryProcessors(
            tableid=tableid,
            query_fields=field_specs,
            collection=collection,
            user=user
        )
    )

    logger.debug("query_to_csv starting")

    encoding = 'utf-8'
    if bom:
        encoding = 'utf-8-sig'

    with open(path, 'w', newline='', encoding=encoding) as f:
        csv_writer = csv.writer(f, delimiter=delimiter)
        if captions:
            header = captions
            if not strip_id and not distinct:
                header = ["id"] + header
            csv_writer.writerow(header)

        for row in query_rows:
            if row_filter is not None and not row_filter(row):
                    continue
            encoded = [
                re.sub("\r|\n", " ", str(f))
                for f in (row[1:] if strip_id or distinct else row)
            ]
            csv_writer.writerow(encoded)

    logger.debug("query_to_csv finished")


def row_has_geocoords(coord_cols, row):
    """Assuming single point"""
    return (
        row[coord_cols[0]] != None
        and row[coord_cols[0]] != ""
        and row[coord_cols[1]] != None
        and row[coord_cols[1]] != ""
    )


def query_to_kml(
    session,
    collection,
    user,
    tableid,
    field_specs,
    path,
    captions,
    host,
    recordsetid=None,
    strip_id=False,
    selected_rows=None,
    selection=None,
    search_synonymy=False,
    attachment_url_warnings=None,
):
    """Build a sqlalchemy query using the QueryField objects given by
    field_specs and send the results to a kml file at the given
    file path.

    See build_query for details of the other accepted arguments.
    """
    set_group_concat_max_len(session.connection())
    query, __ = build_query(
        session,
        collection,
        user,
        tableid,
        field_specs,
        BuildQueryProps(recordsetid=recordsetid, replace_nulls=True,
                        selection=selection, search_synonymy=search_synonymy,
                        resolve_attachment_locations=True,
                        attachment_url_warnings=attachment_url_warnings),
    )
    if selected_rows:
        model = models.models_by_tableid[tableid]
        query = query.filter(model._id.in_(selected_rows))

    query_rows = apply_special_post_query_processing(
        query=query,
        processors=DefaultQueryProcessors(
            tableid=tableid,
            query_fields=field_specs,
            collection=collection,
            user=user
        )
    )

    logger.debug("query_to_kml starting")

    kmlDoc = xml.dom.minidom.Document()

    kmlElement = kmlDoc.createElementNS("http://earth.google.com/kml/2.2", "kml")
    kmlElement.setAttribute("xmlns", "http://earth.google.com/kml/2.2")
    kmlElement = kmlDoc.appendChild(kmlElement)
    documentElement = kmlDoc.createElement("Document")
    documentElement = kmlElement.appendChild(documentElement)

    if not strip_id:
        model = models.models_by_tableid[tableid]
        table = str(model._id).split(".")[0].lower()  # wtfiw
    else:
        table = None

    coord_cols = getCoordinateColumns(field_specs, table != None)

    for row in query_rows:
        if row_has_geocoords(coord_cols, row):
            placemarkElement = createPlacemark(
                kmlDoc, row, coord_cols, table, captions, host
            )
            documentElement.appendChild(placemarkElement)

    with open(path, "wb") as kmlFile:
        # This should be controlled by a preference or argument, because it makes adding 
        # tests difficult.
        kmlFile.write(kmlDoc.toprettyxml("  ", newl="\n", encoding="utf-8"))

    logger.debug("query_to_kml finished")


def getCoordinateColumns(field_specs, hasId):
    coords = {
        "longitude1": -1,
        "latitude1": -1,
        "longitude2": -1,
        "latitude2": -1,
        "latlongtype": -1,
    }
    f = 1 if hasId else 0
    for fld in field_specs:
        if fld.fieldspec.table.name == "Locality":
            jp = fld.fieldspec.join_path
            # BUG: In the cases where the basetable's formatted is added to the query,
            # then the below branch will incorrectly skip incrementing the index.
            # To fix this, simply do all the below logic in `if jp` (rather than continuing)
            # See test: specifyweb.backend.stored_queries.tests.test_execution.TestGetCoordinateColumns.test_formatted_fields)
            if not jp:
                continue
            f_name = jp[-1].name.lower()
            if f_name in coords:
                coords[f_name] = f
        if fld.display:
            f = f + 1

    result = [coords["longitude1"], coords["latitude1"]]
    if coords["longitude2"] != -1 and coords["latitude2"] != -1:
        result.extend([coords["longitude2"], coords["latitude2"]])
        if coords["latlongtype"] != -1:
            result.append(coords["latlongtype"])

    return result


def createPlacemark(kmlDoc, row, coord_cols, table, captions, host):
    # This creates a  element for a row of data.
    # print row
    placemarkElement = kmlDoc.createElement("Placemark")
    extElement = kmlDoc.createElement("ExtendedData")
    placemarkElement.appendChild(extElement)

    # Loop through the columns and create a  element for every field that has a value.
    adj = 0 if table == None else 1
    nameElement = kmlDoc.createElement("name")
    nameText = kmlDoc.createTextNode(row[adj])
    nameElement.appendChild(nameText)
    placemarkElement.appendChild(nameElement)
    for f in range(adj, len(row)):
        if f not in coord_cols:
            dataElement = kmlDoc.createElement("Data")
            dataElement.setAttribute("name", captions[f - adj])
            valueElement = kmlDoc.createElement("value")
            dataElement.appendChild(valueElement)
            valueText = kmlDoc.createTextNode(row[f])
            valueElement.appendChild(valueText)
            extElement.appendChild(dataElement)

    # display coords
    crdElement = kmlDoc.createElement("Data")
    crdElement.setAttribute("name", "coordinates")
    crdValue = kmlDoc.createElement("value")
    crdElement.appendChild(crdValue)
    crdStr = row[coord_cols[1]] + ", " + row[coord_cols[0]]
    if len(coord_cols) >= 4:
        crdStr += " : " + row[coord_cols[3]] + ", " + row[coord_cols[2]]
    if len(coord_cols) == 5:
        crdStr += " (" + row[coord_cols[4]] + ")"
    crdValue.appendChild(kmlDoc.createTextNode(crdStr))
    extElement.appendChild(crdElement)

    # add the url
    if table != None:
        urlElement = kmlDoc.createElement("Data")
        urlElement.setAttribute("name", "go to")
        urlValue = kmlDoc.createElement("value")
        urlElement.appendChild(urlValue)
        urlText = kmlDoc.createTextNode(
            host + "/specify/view/" + table + "/" + str(row[0]) + "/"
        )
        urlValue.appendChild(urlText)
        extElement.appendChild(urlElement)

    # add coords
    if len(coord_cols) == 5:
        coord_type = row[coord_cols[4]].lower()
    elif len(coord_cols) == 4:
        coord_type = "line"
    else:
        coord_type = "point"

    pointElement = kmlDoc.createElement("Point")
    coordinates = row[coord_cols[0]] + "," + row[coord_cols[1]]
    coorElement = kmlDoc.createElement("coordinates")
    coorElement.appendChild(kmlDoc.createTextNode(coordinates))
    pointElement.appendChild(coorElement)

    if coord_type == "point":
        placemarkElement.appendChild(pointElement)
    else:
        multiElement = kmlDoc.createElement("MultiGeometry")
        multiElement.appendChild(pointElement)
        if coord_type == "line":
            lineElement = kmlDoc.createElement("LineString")
            tessElement = kmlDoc.createElement("tessellate")
            tessElement.appendChild(kmlDoc.createTextNode("1"))
            lineElement.appendChild(tessElement)
            coordinates = (
                row[coord_cols[0]]
                + ","
                + row[coord_cols[1]]
                + " "
                + row[coord_cols[2]]
                + ","
                + row[coord_cols[3]]
            )
            coorElement = kmlDoc.createElement("coordinates")
            coorElement.appendChild(kmlDoc.createTextNode(coordinates))
            lineElement.appendChild(coorElement)
            multiElement.appendChild(lineElement)
        else:
            ringElement = kmlDoc.createElement("LinearRing")
            tessElement = kmlDoc.createElement("tessellate")
            tessElement.appendChild(kmlDoc.createTextNode("1"))
            ringElement.appendChild(tessElement)
            coordinates = row[coord_cols[0]] + "," + row[coord_cols[1]]
            coordinates += " " + row[coord_cols[2]] + "," + row[coord_cols[1]]
            coordinates += " " + row[coord_cols[2]] + "," + row[coord_cols[3]]
            coordinates += " " + row[coord_cols[0]] + "," + row[coord_cols[3]]
            coordinates += " " + row[coord_cols[0]] + "," + row[coord_cols[1]]
            coorElement = kmlDoc.createElement("coordinates")
            coorElement.appendChild(kmlDoc.createTextNode(coordinates))
            ringElement.appendChild(coorElement)
            multiElement.appendChild(ringElement)

        placemarkElement.appendChild(multiElement)

    return placemarkElement


def get_query_tables(
    query_fields: Iterable[QueryField], resolve_attachment_locations=False
) -> set[Table]:
    """Return the tables referenced by query field paths."""
    query_fields = list(query_fields)
    tables = {
        table
        for field in query_fields
        for table in tables_in_path(field.fieldspec.root_table, field.fieldspec.join_path)
    }
    tables.update(
        table
        for field in query_fields if field.fieldspec.aggregate_path
        for table in tables_in_path(field.fieldspec.table, field.fieldspec.aggregate_path)
    )
    if any(
        field.fieldspec.is_relationship()
        and field.fieldspec.get_field().type in ('one-to-many', 'many-to-many')
        and attachment_link_relationship(field.fieldspec.table) is not None
        and (
            resolve_attachment_locations
            or field.format_name == ATTACHMENT_URL_AGGREGATOR
        )
        for field in query_fields
    ):
        tables.add(datamodel.get_table_strict('Attachment'))
    return tables


def check_query_permissions(
    collection, user, query_fields: Iterable[QueryField], resolve_attachment_locations=False
) -> None:
    """Check read permissions for query field paths without building the data query.

    Permission failures propagate from check_table_permissions. This checks current
    authorization, not query validity.
    """
    for table_to_read in get_query_tables(query_fields, resolve_attachment_locations):
        check_table_permissions(collection, user, table_to_read, "read")


def run_ephemeral_query(collection, user, spquery):
    """Execute a Specify query from deserialized json and return the results
    as an array for json serialization to the web app.
    """
    logger.info("ephemeral query: %s", spquery)
    limit = spquery.get("limit", 20)
    offset = spquery.get("offset", 0)
    recordsetid = spquery.get("recordsetid", None)
    distinct = spquery["selectdistinct"]
    series = spquery.get('smushed', None)
    search_synonymy = bool(spquery.get("searchsynonymy", False))
    tableid = spquery["contexttableid"]
    count_only = spquery["countonly"]
    format_audits = spquery.get("formatauditrecids", False)

    with models.session_context() as session:
        query_fields = fields_from_json(spquery["fields"])
        return execute(
            session=session,
            collection=collection,
            user=user,
            tableid=tableid,
            distinct=distinct,
            series=series,
            search_synonymy=search_synonymy,
            count_only=count_only,
            query_fields=query_fields,
            limit=limit,
            offset=offset,
            recordsetid=recordsetid,
            formatauditobjs=format_audits,
            selection=parse_selection(spquery.get("selection")),
        )


def recordset(collection, user, user_agent, recordset_info): # pragma: no cover
    "Create a record set from the records matched by a query."
    spquery = recordset_info["fromquery"]
    tableid = spquery["contexttableid"]

    with models.session_context() as session:
        recordset = models.RecordSet()
        recordset.timestampCreated = timezone.now()
        recordset.version = 0
        recordset.collectionMemberId = collection.id
        recordset.dbTableId = tableid
        recordset.name = recordset_info["name"]
        if "remarks" in recordset_info:
            recordset.remarks = recordset_info["remarks"]
        recordset.type = 0
        recordset.createdByAgentID = user_agent.id
        recordset.SpecifyUserID = user.id
        session.add(recordset)
        session.flush()
        new_rs_id = recordset.recordSetId

        model = models.models_by_tableid[tableid]

        field_specs = fields_from_json(spquery["fields"])

        query, __ = build_query(
            session,
            collection,
            user,
            tableid,
            field_specs,
            BuildQueryProps(
                recordsetid=spquery.get("recordsetid", None),
                search_synonymy=spquery.get("searchsynonymy", False),
                selection=parse_selection(spquery.get("selection")),
            ),
        )
        query = query.with_entities(model._id, literal(new_rs_id)).distinct()
        RSI = models.RecordSetItem
        ins = insert(RSI).from_select((RSI.recordId, RSI.RecordSetID), query)
        session.execute(ins)

    return new_rs_id


def return_loan_preps(collection, user, agent, data):
    spquery = data["query"]
    commit = data["commit"]

    tableid = spquery["contexttableid"]
    if not (tableid == Loanpreparation.specify_model.tableId):
        raise AssertionError(
            f"Unexpected tableId '{tableid}' in request. Expected {Loanpreparation.specify_model.tableId}",
            {
                "tableId": tableid,
                "expectedTableId": Loanpreparation.specify_model.tableId,
                "localizationKey": "unexpectedTableId",
            },
        )

    with models.session_context() as session:
        model = models.models_by_tableid[tableid]

        field_specs = fields_from_json(spquery["fields"])

        query, __ = build_query(session, collection, user, tableid, field_specs)
        lrp = orm.aliased(models.LoanReturnPreparation)
        loan = orm.aliased(models.Loan)
        query = query.join(loan).outerjoin(lrp)
        unresolved = (
            sql.functions.coalesce(model.quantity, 0)
            - sql.functions.coalesce(sql.functions.sum(lrp.quantityResolved), 0)
        ).label("unresolved")
        query = query.with_entities(
            model._id, unresolved, loan.loanId, loan.loanNumber
        ).group_by(model._id)
        to_return = [
            (lp_id, quantity, loan_id, loan_no)
            for lp_id, quantity, loan_id, loan_no in query
            if quantity > 0
        ]
        if not commit:
            return to_return
        with transaction.atomic():
            for lp_id, quantity, _, _ in to_return:
                lp = Loanpreparation.objects.select_for_update().get(pk=lp_id)
                was_resolved = lp.isresolved
                lp.quantityresolved = lp.quantityresolved + quantity
                lp.quantityreturned = lp.quantityreturned + quantity
                lp.isresolved = True
                lp.save()

                auditlog.update(
                    lp,
                    agent,
                    None,
                    [
                        FieldChangeInfo(
                            field_name="quantityresolved",
                            old_value=lp.quantityresolved - quantity,
                            new_value=lp.quantityresolved,
                        ),
                        FieldChangeInfo(
                            field_name="quantityreturned",
                            old_value=lp.quantityreturned - quantity,
                            new_value=lp.quantityreturned,
                        ),
                        FieldChangeInfo(
                            field_name="isresolved",
                            old_value=was_resolved,
                            new_value=True,
                        ),
                    ],
                )

                new_lrp = Loanreturnpreparation.objects.create(
                    quantityresolved=quantity,
                    quantityreturned=quantity,
                    loanpreparation_id=lp_id,
                    returneddate=data.get("returneddate", None),
                    receivedby_id=data.get("receivedby", None),
                    createdbyagent=agent,
                    discipline=collection.discipline,
                )
                auditlog.insert(new_lrp, agent)
            loans_to_close = (
                Loan.objects.select_for_update()
                .filter(
                    pk__in={loan_id for _, _, loan_id, _ in to_return},
                    isclosed=False,
                )
                .exclude(loanpreparations__isresolved=False)
            )
            for loan in loans_to_close:
                loan.isclosed = True
                loan.save()
                auditlog.update(
                    loan,
                    agent,
                    None,
                    [
                        {
                            "field_name": "isclosed",
                            "old_value": False,
                            "new_value": True,
                        },
                    ],
                )
        return to_return

def execute(
    session,
    collection,
    user,
    tableid: int,
    distinct: bool,
    series: bool,
    search_synonymy: bool,
    count_only: bool,
    query_fields: list[QueryField],
    limit: int,
    offset: int,
    recordsetid: int | None = None,
    formatauditobjs: bool = False,
    formatter_props: ObjectFormatterProps | None = None,
    selection: QuerySelection | None = None,
    resolve_attachment_urls: bool = True,
):
    "Build and execute a query, returning the results as a data structure for json serialization"

    if formatter_props is None:
        formatter_props = DefaultQueryFormatterProps()

    set_group_concat_max_len(session.info["connection"])
    attachment_url_warnings = set()
    query_props = BuildQueryProps(
        recordsetid=recordsetid,
        formatauditobjs=formatauditobjs,
        distinct=distinct,
        series=series,
        search_synonymy=search_synonymy,
        formatter_props=formatter_props,
        defer_tree_display=(count_only or bool(limit)) and not (
            distinct or series or search_synonymy or formatauditobjs),
        count_only=count_only,
        selection=selection,
        resolve_attachment_urls=resolve_attachment_urls,
        attachment_url_warnings=attachment_url_warnings,
    )
    query, order_by_exprs = build_query(
        session=session,
        collection=collection,
        user=user,
        tableid=tableid,
        query_fields=query_fields,
        props=query_props,
    )

    if count_only:
        if series:
            cat_num_sort_type = 0
            for query_field in query_fields:
                if query_field.fieldspec.get_field() and query_field.fieldspec.get_field().name.lower() == 'catalognumber':
                    cat_num_sort_type = query_field.sort_type
                    break
            series_query = series_post_query(query, limit=SERIES_MAX_ROWS, offset=0, sort_type=cat_num_sort_type, is_count=True)
            count = len(series_query)
        else:
            count = query.count()
        return {
            'count': count,
            **({'attachmentUrlWarning': next(iter(attachment_url_warnings))}
               if attachment_url_warnings else {}),
        }
    else:
        cat_num_col_id = None
        cat_num_sort_type = None
        idx = 0
        for query_field in query_fields:
            if query_field.fieldspec.get_field() and query_field.fieldspec.get_field().name.lower() == 'catalognumber':
                cat_num_col_id = idx
                cat_num_sort_type = query_field.sort_type
                break
            idx += 1
        is_valid_series_query = series and \
            cat_num_col_id is not None \
            and tableid == get_table_id_by_model_name('Collectionobject')

        if is_valid_series_query:
            # order_by_exprs.insert(0, text("MIN(IFNULL(CAST(`CatalogNumber` AS DECIMAL(65)), NULL))")) # doesn't work if there are non-numeric catalog numbers
            # if cat_num_sort_type in {0, 1}:
            #     order_by_exprs.insert(0, text("collectionobject.`CatalogNumber`"))
            # elif cat_num_sort_type == 2:
            #     order_by_exprs.insert(0, text("collectionobject.`CatalogNumber` DESC"))
            order_by_exprs.insert(0, text("collectionobject.`CatalogNumber`"))

            # query = query.limit(SERIES_MAX_ROWS)
            log_sqlalchemy_query(query, logger=logger)
            return {
                'results': series_post_query(query, limit=limit, offset=offset, sort_type=cat_num_sort_type),
                **({'attachmentUrlWarning': next(iter(attachment_url_warnings))}
                   if attachment_url_warnings else {}),
            }
        
        logger.debug("order by: %s", order_by_exprs)
        ranks = query.get_execution_options().get("specify_tree_ranks")
        if ranks is not None:
            query = resolve_page(query, order_by_exprs, ranks, limit, offset)
        else:
            query = query.order_by(*order_by_exprs).offset(offset)
            if limit:
                query = query.limit(limit)

        log_sqlalchemy_query(query, logger=logger)
        results = list(
            apply_special_post_query_processing(
                query=query,
                processors=DefaultQueryProcessors(
                    tableid=tableid,
                    query_fields=query_fields,
                    collection=collection,
                    user=user
                )
            )
        )
        return {
            "results": results,
            **({'attachmentUrlWarning': next(iter(attachment_url_warnings))}
               if attachment_url_warnings else {}),
        }


# REFACTOR: Clean up this and the other QueryConstruct functions
# Make it easier to use for external callers (e.g., tests) and make sure it's
# pure
# Maybe add or merge these to QueryConstruct?
def build_query_construct_base(
    session,
    collection,
    user,
    model,
    base_table: Table,
    props: BuildQueryProps,
):

    id_field = model._id
    catalognumber_field = model.catalogNumber if hasattr(model, 'catalogNumber') else None
    query_construct_query = session.query(id_field)
    if props.series and catalognumber_field:
        query_construct_query = session.query(
            func.group_concat(
                func.concat(
                    id_field,
                    ':',
                    catalognumber_field
                ),
                separator='|'
            ).label('co_id_catnum_paired_values')
        )
    elif props.distinct:
        query_construct_query = session.query(
            func.group_concat(id_field.distinct(), separator=','))

    query = QueryConstruct(
        collection=collection,
        objectformatter=ObjectFormatter(
            collection,
            user,
            props.replace_nulls,
            props=props.formatter_props,
            resolve_attachment_locations=props.resolve_attachment_locations,
            attachment_url_warnings=props.attachment_url_warnings,
        ),
        query=query_construct_query,
        query_user_id=user.id,
        base_table=base_table,
    )
    return query

# REFACTOR: Clean up this and the other QueryConstruct functions
# Make it easier to use for external callers (e.g., tests) and make sure it's
# pure
# Maybe add or merge these to QueryConstruct?
def filter_query_by_recordset(
    session,
    collection,
    query: QueryConstruct,
    id_field: int,
    tableid: int,
    recordsetid: int
):
    recordset = session.query(models.RecordSet).get(recordsetid)
    if recordset is None:
        raise AssertionError(
            f"Unexpected recordset id '{recordsetid}' in request. Recordset not found.",
            {
                "recordsetId": recordsetid,
                "localizationKey": "unexpectedRecordsetId",
            },
        )
    if recordset.collectionMemberId != collection.id:
        raise AssertionError(
            f"Unexpected recordset id '{recordsetid}' in request. Recordset is not in collection '{collection.id}'.",
            {
                "recordsetId": recordsetid,
                "collectionId": collection.id,
                "expectedCollectionId": recordset.collectionMemberId,
                "localizationKey": "unexpectedRecordsetCollection",
            },
        )
    if recordset.dbTableId != tableid:
        raise AssertionError(
            f"Unexpected tableId '{tableid}' in request. Expected '{recordset.dbTableId}'",
            {
                "tableId": tableid,
                "expectedTableId": recordset.dbTableId,
                "localizationKey": "unexpectedTableId",
            },
        )
    return query.join(
        models.RecordSetItem, models.RecordSetItem.recordId == id_field
    ).filter(models.RecordSetItem.recordSet == recordset)

# REFACTOR: Clean up this and the other QueryConstruct functions
# This could probably be folded into add_fields_to_query?
# Though if possible/feasible, we can keep this separate to make testing easier
def apply_where_condition_to_query(
    query: QueryConstruct,
    predicates_by_fieldspec,
    use_implicit_ors: bool = True
):
    if use_implicit_ors:
        implicit_ors = [
            reduce(sql.or_, ps) for ps in predicates_by_fieldspec.values() if ps
        ]

        if implicit_ors:
            where = reduce(sql.and_, implicit_ors)
            query = query.filter(where)
    else:
        predicates = [p for ps in predicates_by_fieldspec.values() for p in ps]
        if predicates:
            query = query.filter(reduce(sql.and_, predicates))
    return query

# REFACTOR: Clean up this and the other QueryConstruct functions
# Make it easier to use for external callers (e.g., tests) and make sure it's
# pure
# Maybe add or merge these to QueryConstruct?
def add_fields_to_query(
    collection,
    user,
    query: QueryConstruct,
    query_fields: list[QueryField],
    series: bool = False,
    formatauditobjs: bool = False,
    use_implicit_ors: bool = True,
    defer_tree_display: bool = False,
    count_only: bool = False,
    resolve_attachment_urls: bool = True,
):
    query_fields = list(query_fields)
    ordinary_predicates = defaultdict(list)
    # BUG: for Queries based on tree tables, #8560 might still occur
    # See https://github.com/specify/specify7/pull/8670
    if not is_tree_table(query.base_table) and any(rank_path(f.fieldspec) is not None for f in query_fields):
        for query_field in query_fields:
            if (rank_path(query_field.fieldspec) is None
                    and (query_field.op_num != 8 or query_field.negate)):
                query, _, predicate = query_field.add_to_query(
                    query, formatauditobjs=formatauditobjs, collection=collection, user=user)
                if predicate is not None:
                    ordinary_predicates[query_field.fieldspec].append(predicate)
        query = apply_where_condition_to_query(query, ordinary_predicates, use_implicit_ors)
        tree_tables = {
            rank_path(f.fieldspec)[1].relatedModelName
            for f in query_fields if rank_path(f.fieldspec) is not None
        }
        # Grouped/formatted object queries retain eager resolution. A page may
        # defer scalar ranks from one tree table without changing row semantics.
        defer_tree_display = defer_tree_display and len(tree_tables) == 1 and all(
            not f.fieldspec.is_relationship() and f.fieldspec.get_field() is not None
            for f in query_fields
        )
        query = prepare_tree_ranks(query, query_fields, defer_tree_display, count_only)
    ranks = query.join_cache.get("tree_ranks")
    order_by_exprs = []
    selected_fields = []
    predicates_by_fieldspec = defaultdict(list)
    for query_field in query_fields:
        if ranks is not None:
            ranks.current_field = query_field
            ranks.current_rank = None
        sort_type = QuerySort.by_id(query_field.sort_type)

        if series and query_field.fieldspec.get_field() and query_field.fieldspec.get_field().name.lower() == 'catalognumber':
            _, _, predicate = query_field.add_to_query(query, formatauditobjs=formatauditobjs)
            if predicate is not None and query_field.fieldspec not in ordinary_predicates:
                predicates_by_fieldspec[query_field.fieldspec].append(predicate)
            continue

        query, field, predicate = query_field.add_to_query(
            query, formatauditobjs=formatauditobjs, collection=collection, user=user
        )

        if field is None:
            # Keep the result column in place when a displayed tree rank is
            # missing, while omitting its filter and sort behavior.
            if query_field.display:
                query = query.add_columns(sql.null())
            continue

        formatted_field = None
        if query_field.display:
            attachment_spec = attachment_url_field(
                query_field.fieldspec,
                include_location=query.objectformatter.resolve_attachment_locations,
            ) if resolve_attachment_urls else None
            if attachment_spec is not None:
                query, attachment_field, _, _ = attachment_spec.add_spec_to_query(
                    query, attachment_url_tagged=True
                )
                formatted_field = query.objectformatter.fieldformat(
                    query_field, attachment_field
                )
                asset_config, warning = asset_url_config(collection)
                if warning and query.objectformatter.attachment_url_warnings is not None:
                    query.objectformatter.attachment_url_warnings.add(warning)
                formatted_field = sql.type_coerce(
                    formatted_field, AttachmentURLType(asset_config)
                )
            else:
                formatted_field = query.objectformatter.fieldformat(query_field, field)
                if isinstance(field.type, AttachmentURLAggregateType):
                    formatted_field = sql.type_coerce(formatted_field, field.type)
            query = query.add_columns(formatted_field)
            selected_fields.append(formatted_field)
            if (ranks is not None and ranks.current_rank is not None
                    and rank_path(query_field.fieldspec) is not None
                    and path_key(query_field.fieldspec) in ranks.deferred):
                ranks.displays[len(query.query.column_descriptions) - 1] = (
                    query_field, ranks.current_rank, query.objectformatter)


        if sort_type is not None:
            order_by_exprs.append(sort_type(field))

        if predicate is not None and query_field.fieldspec not in ordinary_predicates:
            predicates_by_fieldspec[query_field.fieldspec].append(predicate)
    query = apply_where_condition_to_query(query, predicates_by_fieldspec, use_implicit_ors)
    return query, selected_fields, order_by_exprs

# REFACTOR: Clean up this and the other QueryConstruct functions
# Make it easier to use for external callers (e.g., tests) and make sure it's
# pure
# Maybe add or merge these to QueryConstruct?
def search_on_synonyms(
    query: QueryConstruct,
    query_fields: list[QueryField],
    base_table: Table,
):
    synonymy_table = _pick_synonymy_table(query_fields, base_table)
    if synonymy_table is None:
        logger.info("search_synonymy requested but no tree table found... skipping")
    else:
        synonymized_query = synonymize_tree_query(query.query, synonymy_table)
        query = query._replace(query=synonymized_query)
    return query

def build_query(
    session,
    collection,
    user,
    tableid: int,
    query_fields: Iterable[QueryField],
    props: BuildQueryProps = BuildQueryProps(),
):
    """Build a sqlalchemy query using the QueryField objects given by
    field_specs.

    session = an sqlalchemy Session instance.

    collection = an instance of specifyweb.specify.models.Collection.
    Returned records will be filtered to the scope of the collection.

    user = an instance of specifyweb.specify.models.Specifyuser.  The
    user will be used in the lookup process for any formatters that
    are used.

    tableid = an integer that indicates the "base table" of the query.
    See specify_datamodel.xml.

    field_specs = [QueryField instances] defining the fields of
    the Specify query.

    recordsetid = integer id of a row from the RecordSet table. Results
    will be filtered to items from the given record set unless None.

    replace_nulls = if True, replace null values with ""

    distinct = if True, group by all display fields, and return all record IDs associated with a row

    series = (only for CO) if True, group by all display fields.
    Group catalog numbers that fall within the same range together.
    Return all record IDs associated with a row.

    search_synonymy = if True, search synonym nodes as well, and return all record IDs associated with parent node

    defer_tree_display = internal execution mode: display-only scalar ranks
    remain unresolved until resolve_page() selects the requested page. Direct
    callers that execute the returned query must leave this disabled.
    """
    base_table = datamodel.get_table_by_id_strict(tableid)
    model = models.models_by_tableid[tableid]
    if props.selection is not None and (props.distinct or props.series):
        raise BadRequest("Record selection is not supported for grouped query results.")
    id_field = model._id
    query = build_query_construct_base(
        session=session,
        collection=collection,
        user=user,
        base_table=base_table,
        model=model,
        props=props,
    )

    root_table = datamodel.get_table_by_id_strict(tableid)
    visibility_filter = query.query_visibility_filter(model, root_table)
    if visibility_filter is not None:
        query = query.filter(visibility_filter)

    query_fields = list(transform_field_specs(query_fields, user))

    check_query_permissions(
        collection, user, query_fields,
        resolve_attachment_locations=props.resolve_attachment_locations,
    )

    query = filter_by_collection(model, query, collection)

    if props.recordsetid is not None:
        logger.debug("joining query to recordset: %s", props.recordsetid)
        query = filter_query_by_recordset(
            session=session,
            collection=collection,
            query=query,
            id_field=id_field,
            tableid=tableid,
            recordsetid=props.recordsetid
        )

    query, selected_fields, order_by_exprs = add_fields_to_query(
        collection=collection,
        user=user,
        query=query,
        query_fields=query_fields,
        series=props.series,
        formatauditobjs=props.formatauditobjs,
        use_implicit_ors=props.implicit_or,
        defer_tree_display=props.defer_tree_display and not (
            props.distinct or props.series or props.search_synonymy or props.formatauditobjs),
        count_only=props.count_only,
        resolve_attachment_urls=props.resolve_attachment_urls,
    )

    if props.series:
        query = group_by_displayed_fields(query, selected_fields, ignore_cat_num=True)
    elif props.distinct:
        query = group_by_displayed_fields(query, selected_fields)

    if props.search_synonymy:
        query = search_on_synonyms(query, query_fields, base_table)

    internal_predicate = query.get_internal_filters()
    query = query.filter(internal_predicate)

    ranks = query.join_cache.get("tree_ranks")
    if ranks is not None and props.defer_tree_display and not (
            props.distinct or props.series or props.search_synonymy or props.formatauditobjs):
        ranks.row_ids = [id_field, *[
            alias._id for key, alias in query.join_cache.items()
            if isinstance(key, tuple) and len(key) == 2
            and isinstance(key[1], str)
            and getattr(key[0], key[1]).property.uselist
        ]]
    query_with_selection = apply_selection(query.query, id_field, props.selection)
    # REFACTOR: We can remove the specify_tree_ranks execution option
    # Only tests are using it at the moment
    return query_with_selection.execution_options(
        specify_tree_ranks=ranks
    ), order_by_exprs

def series_post_query(query, limit=40, offset=0, sort_type=0, co_id_cat_num_pair_col_index=0, is_count=False):
    """Transform the query results by removing the co_id:catnum pair column
    and adding a co_id colum and formatted catnum range column.
    Sort the results by the first catnum in the range."""

    def parse_catalog_for_comparing(s):
        def check_for_decimal(s):
            decimal_match = re.search(r'\d+\.\d+', s)
            if decimal_match:
                return decimal_match.group()
            return None

        try:
            num = int(s)
            return (num, '', '')
        except ValueError:
            decimal_match_str = check_for_decimal(s)
            if decimal_match_str:
                num, dec = decimal_match_str.split('.')
                match = re.search(rf'(\D*)({num}\.{dec})(.*)', s)
                if match:
                    prefix, number, postfix = match.groups()
                    prefix = prefix if prefix else '' 
                    postfix = postfix if postfix else '' 
                    return (int(float(number)), prefix, postfix)
            
            # Match integer-integer string, like "1234-5678" so that the number 12345678 is parsed
            match = re.search(r'^(\d+)-(\d+)$', s)
            if match:
                num1, num2 = match.groups()
                combined_number = int(str(num1) + str(num2))  # Concatenate as strings, then convert to int
                return (combined_number, '', '')
            
            # Match string-interger string, like "abc-1234" so that the number 1234 is parsed
            match = re.search(r'(\D*)(\d+)', s)
            if match:
                prefix, number = match.groups()
                prefix = prefix if prefix else '' 
                return (int(number), prefix, '')

            match = re.search(r'(\D*)(\d+)(.*)', s)
            if match:
                prefix, number, postfix = match.groups()
                prefix = prefix if prefix else '' 
                postfix = postfix if postfix else '' 
                return (int(number), prefix, postfix)
            
            return (None, s, '')

    def catalog_sort_key(x):
        num, prefix, postfix = parse_catalog_for_comparing(x[1])
        return (prefix, num, postfix if num is not None else x[1])

    def are_adjacent(cat1, cat2):
        num1, prefix1, postfix1 = parse_catalog_for_comparing(cat1)
        num2, prefix2, postfix2 = parse_catalog_for_comparing(cat2)
        return prefix1 == prefix2 and \
               postfix1 == postfix2 and \
               num1 is not None and \
               num2 is not None and \
               (num1 + 1 == num2 or num1 == num2)

    def group_consecutive_ranges(lst):
        def group_consecutives(acc, x):
            if not acc or not are_adjacent(acc[-1][-1][1], x[1]):
                acc.append([x])
            else:
                acc[-1].append(x)
            return acc

        grouped = reduce(group_consecutives, lst, [])
        return [
            (','.join([x[0] for x in group]),
             f"{group[0][1]} - {group[-1][1]}" if len(group) > 1 else f"{group[0][1]}")
            for group in grouped
        ]

    def process_row(row):
        co_id_cat_num_seq = row[co_id_cat_num_pair_col_index]
        if row[co_id_cat_num_pair_col_index] is None:
            return []

        sorted_pairs = sorted(
            [[item if item else '0'
              for item in pair.split(':')]
              for pair in co_id_cat_num_seq.split(',') if isinstance(co_id_cat_num_seq, str)],
            key=catalog_sort_key
        )
        co_id_cat_num_consecutive_pairs = group_consecutive_ranges(sorted_pairs)
        return [
            [co_id, cat_num_series] + (
                list(row[1:]) if co_id_cat_num_pair_col_index == 0
                else list(row[:co_id_cat_num_pair_col_index]) + list(row[co_id_cat_num_pair_col_index + 1:])
            )
            for co_id, cat_num_series in co_id_cat_num_consecutive_pairs
        ]

    # Process and flatten the results
    results = [item for sublist in map(process_row, list(query)) for item in sublist]

    # Reorder the final results based on sort_type
    if sort_type == 2:
        results = results[::-1]

    if is_count:
        return results

    series_limit = limit if limit else SERIES_MAX_ROWS
    offset = offset if offset else 0
    return results[offset:offset + series_limit]

def apply_special_post_query_processing(query,
                                        processors: list[Callable[[list], list]],
                                        batch_size=7000):
    for raw_row in query.yield_per(batch_size):
        row = list(raw_row)
        for processor in processors:
            row = processor(row)
        yield tuple(row)
