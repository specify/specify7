import unicodedata
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from django.db.models import Q

from specifyweb.backend.permissions.exceptions import PermissionsException
from specifyweb.specify.api.exceptions import InvalidExportFeedException
from specifyweb.specify.models import Spappresource, Spappresourcedata, Spappresourcedir


DWCA_MIME_TYPE = 'application/vnd.specify.dwca+xml'


class PublishingAccessDenied(PermissionsException):
    status_code = 403

    def to_json(self):
        return {'PublishingAccessDenied': 'Specifyuser must be an institution admin'}


def _normalize_resource_name(name):
    normalized_name = unicodedata.normalize('NFKD', name or '').casefold()
    return ''.join(
        character
        for character in normalized_name
        if not unicodedata.category(character).startswith('M')
    ).rstrip(' ')


def is_publishing_resource(name, mimetype, feed_resource_names=()):
    return (
        _normalize_resource_name(name) in {'exportfeed', *feed_resource_names}
        or (mimetype or '').lower() == DWCA_MIME_TYPE
    )


def parse_export_feed(data):
    if not data or not data.strip():
        raise InvalidExportFeedException('ExportFeed must contain a non-empty XML feed.')
    try:
        root = ElementTree.fromstring(data)
    except (ElementTree.ParseError, DefusedXmlException) as error:
        raise InvalidExportFeedException('ExportFeed must contain valid XML.') from error
    if not root.findall('.//item'):
        raise InvalidExportFeedException('ExportFeed must contain at least one item.')
    return root


def validate_export_feed_data(name, data):
    if _normalize_resource_name(name) == 'exportfeed':
        parse_export_feed(data)


def export_feed_resource_names():
    from specifyweb.backend.context.app_resource import get_app_resource_from_db

    feed = get_app_resource_from_db(None, None, 'Common', 'ExportFeed')
    if feed is None:
        return frozenset()
    root = parse_export_feed(feed[0])
    return frozenset(
        _normalize_resource_name(name)
        for item in root.iter('item')
        for attribute in ('definition', 'metadata')
        if (name := item.get(attribute))
    )


def publishing_resources_q(prefix='', *, feed_resource_names=None, using=None):
    if feed_resource_names is None:
        feed_resource_names = export_feed_resource_names()
    protected_resource_ids = [
        resource_id
        for resource_id, name, mimetype in Spappresource.objects.using(using).values_list(
            'pk', 'name', 'mimetype'
        ).iterator()
        if is_publishing_resource(name, mimetype, feed_resource_names)
    ]
    return Q(
        **{f'{prefix}pk__in': protected_resource_ids}
    )


def publishing_resource_ids():
    return tuple(
        Spappresource.objects.filter(publishing_resources_q()).values_list(
            'pk', flat=True
        )
    )


def ensure_publishing_values(user, name, mimetype):
    if user.is_admin():
        return
    if is_publishing_resource(name, mimetype) or is_publishing_resource(
        name, mimetype, export_feed_resource_names()
    ):
        raise PublishingAccessDenied()


def ensure_publishing_access(
    user, obj, include_directories=False, *, is_admin=None, feed_resource_names=None
):
    if not isinstance(obj, (Spappresource, Spappresourcedata)) and not (
        include_directories and isinstance(obj, Spappresourcedir)
    ):
        return
    if (is_admin if is_admin is not None else user.is_admin)():
        return
    if isinstance(obj, Spappresourcedata):
        resource = obj.spappresource if obj.spappresource_id else None
    elif isinstance(obj, Spappresource):
        resource = obj
    else:
        resource = None
        if obj.pk and obj.sppersistedappresources.filter(
            publishing_resources_q(using=obj._state.db)
        ).exists():
            raise PublishingAccessDenied()
    if resource and (
        is_publishing_resource(resource.name, resource.mimetype)
        or is_publishing_resource(
            resource.name,
            resource.mimetype,
            feed_resource_names
            if feed_resource_names is not None
            else export_feed_resource_names(),
        )
    ):
        raise PublishingAccessDenied()


def filter_publishing_resources(queryset, user, *, is_admin=None):
    if queryset.model not in (Spappresource, Spappresourcedata):
        return queryset
    if (is_admin if is_admin is not None else user.is_admin)():
        return queryset
    if queryset.model is Spappresource:
        return queryset.exclude(publishing_resources_q(using=queryset.db))
    if queryset.model is Spappresourcedata:
        return queryset.exclude(
            publishing_resources_q('spappresource__', using=queryset.db)
        )
    return queryset


def ensure_no_publishing_cascade(collector):
    protected_paths = {
        Spappresource: '',
        Spappresourcedata: 'spappresource__',
        Spappresourcedir: 'sppersistedappresources__',
    }
    for model, objects in collector.data.items():
        if model in protected_paths and objects:
            queryset = model.objects.using(collector.using).filter(
                pk__in=[obj.pk for obj in objects]
            )
            if queryset.filter(publishing_resources_q(
                protected_paths[model], using=collector.using
            )).exists():
                raise PublishingAccessDenied()
    for queryset in collector.fast_deletes:
        if queryset.model in protected_paths and queryset.filter(
            publishing_resources_q(
                protected_paths[queryset.model], using=collector.using
            )
        ).exists():
            raise PublishingAccessDenied()
