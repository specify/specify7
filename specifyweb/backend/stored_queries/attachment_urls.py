from types import SimpleNamespace
from urllib.parse import urlencode, urlsplit, urlunsplit

from django.conf import settings
from django.core.exceptions import BadRequest
from sqlalchemy import String, sql
from sqlalchemy.types import TypeDecorator

from specifyweb.backend.attachment_gw import views as attachment_gw
from specifyweb.specify.datamodel import datamodel

ATTACHMENT_URL_AGGREGATOR = 'Attachment URLs'


def validate_attachment_aggregate_filter(op_num, negate):
    if op_num is None or op_num == 12 or (op_num == 8 and not negate):
        return
    raise BadRequest(
        'Filtering attachment URL aggregates is not supported; '
        'filter an individual attachment field instead.'
    )


def attachment_link_relationship(table):
    relationship = table.get_field('attachment')
    return (
        relationship
        if relationship is not None
        and relationship.is_relationship
        and relationship.relatedModelName == 'Attachment'
        and relationship.type in ('many-to-one', 'one-to-one')
        else None
    )


def attachment_aggregate_spec(spec):
    if attachment_url_field(spec, include_location=True) is None:
        return None
    first_many = None
    for index, field in enumerate(spec.join_path):
        if field.is_relationship and field.type in ('one-to-many', 'many-to-many'):
            if first_many is None:
                first_many = index
            if field.type != 'one-to-many':
                continue
            table = datamodel.get_table_strict(field.relatedModelName)
            attachment = attachment_link_relationship(table)
            suffix = spec.join_path[index + 1:]
            if attachment is not None and suffix and suffix[0] == attachment and len(suffix) <= 2:
                root = spec.join_path[first_many]
                return spec._replace(
                    join_path=spec.join_path[:first_many + 1],
                    table=datamodel.get_table_strict(root.relatedModelName),
                    aggregate_path=(
                        spec.join_path[first_many + 1:index + 2]
                        if first_many != index else None
                    ),
                )
    return None


def _nonblank(column):
    stripped = column
    for character in ('\t', '\n', '\r', '\f', '\v'):
        stripped = sql.func.replace(stripped, character, '')
    return sql.func.nullif(sql.func.trim(stripped), '') != None


def attachment_url_field(spec, include_location=False):
    if spec.table.name != 'Attachment':
        return None
    field = spec.get_field()
    if field is not None and not field.is_relationship and field.name == 'resourceURL':
        return spec
    if not include_location:
        return None
    if field is None:
        path = spec.join_path
    elif field.is_relationship:
        path = spec.join_path
    elif field.name == 'attachmentLocation':
        path = spec.join_path[:-1]
    else:
        return None
    return spec._replace(join_path=(*path, spec.table.get_field('resourceURL', strict=True)))


def asset_url_config(collection):
    if attachment_gw.server_urls is None:
        return None, 'unavailable'
    if settings.WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET:
        return None, 'protected'
    read_url = attachment_gw.server_urls.get('read')
    if not read_url:
        return None, 'unavailable'
    collection_name = attachment_gw.get_collection(
        SimpleNamespace(specify_collection=collection)
    )
    return (read_url, collection_name), None


def attachment_url_expression(model, asset_config, tagged=False):
    external = sql.case(
        [(_nonblank(model.resourceURL), model.resourceURL)],
        else_=None,
    )
    if asset_config is None:
        return sql.literal('E') + external if tagged else external

    read_url, collection_name = asset_config
    if tagged:
        # Distinguish external URLs from managed filenames until result decoding.
        managed = sql.literal('M') + model.attachmentLocation
        external = sql.literal('E') + external
    else:
        parts = urlsplit(read_url)
        params = urlencode({'coll': collection_name, 'type': 'O'})
        prefix = urlunsplit((
            parts.scheme, parts.netloc, parts.path,
            '&'.join(filter(None, (parts.query, params, 'filename='))), '',
        ))
        managed = sql.literal(prefix) + model.attachmentLocation
    return sql.func.coalesce(
        external,
        sql.case([(_nonblank(model.attachmentLocation), managed)], else_=None),
    )


class AttachmentURLType(TypeDecorator):
    impl = String
    cache_ok = True

    def __init__(self, asset_config):
        super().__init__()
        self.asset_config = asset_config

    def process_result_value(self, value, dialect):
        if not value:
            return value
        if value[0] == 'E':
            return value[1:]
        if value[0] != 'M' or self.asset_config is None:
            raise ValueError('Invalid attachment URL projection')
        read_url, collection_name = self.asset_config
        parts = urlsplit(read_url)
        params = urlencode({
            'coll': collection_name,
            'type': 'O',
            'filename': value[1:],
        })
        return urlunsplit((
            parts.scheme, parts.netloc, parts.path,
            '&'.join(filter(None, (parts.query, params))), parts.fragment,
        ))


class AttachmentURLAggregateType(TypeDecorator):
    impl = String
    cache_ok = True

    def __init__(self, asset_config, separator):
        super().__init__()
        self.asset_config = asset_config
        self.separator = separator

    def process_result_value(self, value, dialect):
        if not value:
            return value
        url_type = AttachmentURLType(self.asset_config)
        return self.separator.join(
            url_type.process_result_value(bytes.fromhex(item).decode('utf-8'), dialect)
            for item in value.split(',')
        )
