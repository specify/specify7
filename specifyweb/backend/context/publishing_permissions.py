import logging
import unicodedata
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from django.db.models import Q

from specifyweb.backend.permissions.exceptions import PermissionsException
from specifyweb.specify.api.exceptions import InvalidExportFeedException
from specifyweb.specify.models import (
    Collection, Specifyuser, Spappresource, Spappresourcedata, Spappresourcedir,
)


DWCA_MIME_TYPE = 'application/vnd.specify.dwca+xml'
logger = logging.getLogger(__name__)


class PublishingAccessDenied(PermissionsException):
    status_code = 403

    def to_json(self):
        return {'PublishingAccessDenied': 'Specifyuser must be an institution admin'}


class InvalidPublishingFeed(PublishingAccessDenied):
    def to_json(self):
        return {'PublishingAccessDenied': 'An institution administrator must repair the invalid ExportFeed'}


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
        root = ElementTree.fromstring(data.encode('utf-8') if isinstance(data, str) else data)
    except (ElementTree.ParseError, DefusedXmlException, LookupError, ValueError) as error:
        raise InvalidExportFeedException('ExportFeed must contain valid XML.') from error
    return root


def validate_export_feed_data(name, data):
    if _normalize_resource_name(name) == 'exportfeed':
        parse_export_feed(data)


def export_feed_resource_contexts(*, for_write=False):
    from specifyweb.backend.context.app_resource import get_app_resource_from_db, get_usertype

    feed = get_app_resource_from_db(None, None, 'Common', 'ExportFeed')
    if feed is None:
        return {}
    try:
        root = parse_export_feed(feed[0])
    except InvalidExportFeedException:
        logger.warning('Stored ExportFeed is invalid; an institution administrator must repair it')
        if for_write:
            raise InvalidPublishingFeed() from None
        return {}
    contexts = {}
    for item in root.iter('item'):
        collection_id = item.get('collectionid', item.get('collectionId'))
        user_id = item.get('userid', item.get('userId'))
        if collection_id:
            collection_id = collection_id.lstrip('0') or '0'
        if user_id:
            user_id = user_id.lstrip('0') or '0'
        collection = (
            Collection.objects.filter(pk=collection_id).first()
            if collection_id and collection_id.isdecimal() and len(collection_id) <= 10
            else None
        )
        user = (
            Specifyuser.objects.filter(pk=user_id).first()
            if user_id and user_id.isdecimal() and len(user_id) <= 10
            else None
        )
        context = (
            (collection.pk, collection.discipline_id, user.pk, get_usertype(user))
            if collection is not None and user is not None else None
        )
        if context is None:
            logger.warning('ExportFeed item context cannot be resolved; its resource names are protected globally')
        for attribute in ('definition', 'metadata'):
            if name := item.get(attribute):
                contexts.setdefault(_normalize_resource_name(name), []).append(context)
    return contexts


def export_feed_resource_names(*, for_write=False):
    return frozenset(export_feed_resource_contexts(for_write=for_write))


def _feed_reference_matches(name, directory, contexts):
    # Mirror get_app_resource_dirs_for_level, including potential shadow directories.
    for context in contexts.get(_normalize_resource_name(name), ()):
        if context is None or directory is None:
            return True
        collection_id, discipline_id, user_id, usertype = context
        if directory.ispersonal:
            if (directory.collection_id, directory.discipline_id, directory.specifyuser_id) == (
                collection_id, discipline_id, user_id
            ):
                return True
        elif directory.collection_id == collection_id and directory.discipline_id == discipline_id:
            if directory.usertype is None or (
                usertype is not None
                and _normalize_resource_name(directory.usertype) == _normalize_resource_name(usertype)
            ):
                return True
        elif directory.collection_id is None:
            if directory.discipline_id is None:
                return True
            if directory.discipline_id == discipline_id and directory.usertype is None:
                return True
    return False


def _is_protected_resource(resource, contexts):
    return is_publishing_resource(resource.name, resource.mimetype) or _feed_reference_matches(
        resource.name, resource.spappresourcedir if resource.spappresourcedir_id else None, contexts
    )


def publishing_resources_q(prefix='', *, feed_resource_contexts=None, using=None):
    if feed_resource_contexts is None:
        feed_resource_contexts = export_feed_resource_contexts()
    protected_resource_ids = [
        resource.pk
        for resource in Spappresource.objects.using(using).select_related('spappresourcedir').iterator()
        if _is_protected_resource(resource, feed_resource_contexts)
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


def ensure_publishing_values(user, name, mimetype, *, directory=None, for_write=False):
    if user.is_admin():
        return
    contexts = export_feed_resource_contexts(for_write=for_write)
    if is_publishing_resource(name, mimetype) or _feed_reference_matches(name, directory, contexts):
        raise PublishingAccessDenied()


def ensure_publishing_access(
    user, obj, include_directories=False, *, is_admin=None, feed_resource_contexts=None,
    for_write=False,
):
    if not isinstance(obj, (Spappresource, Spappresourcedata)) and not (
        include_directories and isinstance(obj, Spappresourcedir)
    ):
        return
    if (is_admin if is_admin is not None else user.is_admin)():
        return
    if for_write:
        feed_resource_contexts = export_feed_resource_contexts(for_write=True)
    if isinstance(obj, Spappresourcedata):
        resource = obj.spappresource if obj.spappresource_id else None
    elif isinstance(obj, Spappresource):
        resource = obj
    else:
        resource = None
        if obj.pk:
            contexts = (
                feed_resource_contexts
                if feed_resource_contexts is not None else export_feed_resource_contexts()
            )
            for child in obj.sppersistedappresources.all():
                child.spappresourcedir = obj
                if _is_protected_resource(child, contexts):
                    raise PublishingAccessDenied()
    if resource and _is_protected_resource(
        resource,
        feed_resource_contexts
        if feed_resource_contexts is not None else export_feed_resource_contexts(),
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
            feed_resource_contexts = export_feed_resource_contexts(for_write=True)
            queryset = model.objects.using(collector.using).filter(
                pk__in=[obj.pk for obj in objects]
            )
            if queryset.filter(publishing_resources_q(
                protected_paths[model], using=collector.using,
                feed_resource_contexts=feed_resource_contexts,
            )).exists():
                raise PublishingAccessDenied()
    for queryset in collector.fast_deletes:
        if queryset.model in protected_paths and queryset.exists():
            feed_resource_contexts = export_feed_resource_contexts(for_write=True)
            if queryset.filter(publishing_resources_q(
                protected_paths[queryset.model], using=collector.using,
                feed_resource_contexts=feed_resource_contexts,
            )).exists():
                raise PublishingAccessDenied()
