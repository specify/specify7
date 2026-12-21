"""
Logic for finding App Resources

Specify Application resources are hierarchical in nature and may be stored in either the
database or the filesystem with database resources taking precedence over the filesystem.
"""
import copy
import errno
import json
import logging
import os
from xml.etree import ElementTree
from xml.sax.saxutils import quoteattr

from django.conf import settings

from specifyweb.specify.models import Spappresourcedir, Spappresourcedata

logger = logging.getLogger(__name__)

# The resource hierarchy procedes from resources that are specific to the user
# up through resources that are valid in any context. More specific resources
# take priority.
DIR_LEVELS = ['Personal', 'UserType', 'Collection', 'Discipline', 'Common', 'Backstop']

# At the discipline level of the hierarchy, filesystem resources are found in
# the directories were defined in "disciplines.xml" but are now defined here.
DISCIPLINE_DIRS = {
    "fish": "fish",
    "herpetology": "herpetology",
    "paleobotany": "invertpaleo",
    "invertpaleo": "invertpaleo",
    "vertpaleo": "vertpaleo",
    "bird": "bird",
    "mammal": "mammal",
    "insect": "insect",
    "botany": "botany",
    "invertebrate": "invertebrate",
    "geology": "geology",
}
FORM_RESOURCE_EXCLUDED_LST = [
    "backstop/system.views.xml",
]

# get_app_resource is the main interface provided by this module
def get_app_resource(collection, user, resource_name, additional_default=False):
    """Fetch the named app resource in the context of the given user and collection.
    Returns the resource data and mimetype as a pair.
    """
    logger.info('looking for app resource %r for user %s in %s',
                resource_name, user and user.name, collection and collection.collectionname)

    # Data View queries are keyed by table, so a more-specific resource can
    # override individual tables while inheriting the remaining definitions.
    if resource_name == 'DataViewQueries':
        return get_data_view_queries_resource(collection, user)

    # UIFormatters + additional_default: return Backstop only (same contract as
    # TypeSearches with additionaldefault=true). Do not merge custom resources.
    if resource_name == 'UIFormatters' and additional_default:
        return load_resource_at_level(collection, user, 'Backstop', resource_name)

    # Handling for DataObjFormatters / UIFormatters to support fallback to defaults.
    # Custom resources at a more-specific level would otherwise fully replace
    # backstop definitions (see #6243, #8676).
    if resource_name in ('DataObjFormatters', 'UIFormatters'):
        custom_formatter = None
        custom_level = None

        # Try to search for the custom formatter first
        for level in DIR_LEVELS:
            # First look in the database.
            from_db = get_app_resource_from_db(collection, user, level, resource_name)
            if from_db is not None:
                custom_formatter = from_db
                custom_level = level
                break

            # If resource was not found, look on the filesystem.
            from_fs = load_resource_at_level(collection, user, level, resource_name)
            if from_fs is not None:
                custom_formatter = from_fs
                custom_level = level
                break

        # If custom formatter not found, try to load the default formatter from the backstop level
        default_formatter = load_resource_at_level(collection, user, 'Backstop', resource_name)

        if resource_name == 'UIFormatters':
            # Merge by format name: many UIFormatters share the same class
            # (e.g. several CatalogNumber* formats on CollectionObject).
            # Order: most-specific custom → Common → Backstop so overlapping
            # names keep the most-specific definition (#8676).
            if custom_formatter is not None:
                merged_xml = custom_formatter[0]

                # When custom is above Common, also pull Common definitions.
                if custom_level not in ('Common', 'Backstop'):
                    common_formatter = get_app_resource_from_db(
                        collection, user, 'Common', resource_name
                    )
                    if common_formatter is None:
                        common_formatter = load_resource_at_level(
                            collection, user, 'Common', resource_name
                        )
                    if common_formatter is not None:
                        merged_xml = merge_ui_formatters(
                            merged_xml, common_formatter[0]
                        )

                if default_formatter is not None:
                    merged_xml = merge_ui_formatters(
                        merged_xml, default_formatter[0]
                    )

                return merged_xml, custom_formatter[1], custom_formatter[2]

            if default_formatter is not None:
                return default_formatter

            return None

        # DataObjFormatters: merge by class with Backstop only.
        if custom_formatter is not None and default_formatter is not None:
            merged_formatter = merge_formatters(
                custom_formatter[0], default_formatter[0]
            )
            return merged_formatter, custom_formatter[1], custom_formatter[2]

        # Return the custom formatter if it exists, otherwise return the default
        if custom_formatter is not None:
            return custom_formatter

        if default_formatter is not None:
            return default_formatter

        return None

    if not additional_default:
        # Traverse the hierarchy.
        for level in DIR_LEVELS:
            # First look in the database.
            from_db = get_app_resource_from_db(collection, user, level, resource_name)
            if from_db is not None: return from_db

            # If resource was not found, look on the filesystem.
            from_fs = load_resource_at_level(collection, user, level, resource_name)
            if from_fs is not None: return from_fs
            # Continue to next higher level of hierarchy.

    # If additional_default is True, add the resource from the Backstop level.
    if additional_default:
        # Then check the backstop level in the filesystem.
        from_fs = load_resource_at_level(collection, user, 'Backstop', resource_name)
        if from_fs is not None: return from_fs

    # resource was not found
    return None


def _is_valid_data_view_query_field(value):
    """Return True when a value matches the serialized SpQueryField contract."""
    if not isinstance(value, dict):
        return False
    return (
        isinstance(value.get('stringId'), str)
        and isinstance(value.get('fieldName'), str)
        and isinstance(value.get('tableList'), str)
        and isinstance(value.get('isDisplay'), bool)
        and isinstance(value.get('isNot'), bool)
        and isinstance(value.get('sortType'), (int, float))
        and not isinstance(value.get('sortType'), bool)
        and isinstance(value.get('operStart'), (int, float))
        and not isinstance(value.get('operStart'), bool)
        and value['operStart'] in range(19)
        and isinstance(value.get('startValue'), str)
        and (
            'isRelFld' in value
            and (
                value.get('isRelFld') is None
                or isinstance(value.get('isRelFld'), bool)
            )
        )
    )


def _is_valid_data_view_query_definition(value):
    """Return True when a value matches a usable DataView query definition."""
    if not isinstance(value, dict):
        return False
    fields = value.get('fields')
    return isinstance(fields, list) and all(
        _is_valid_data_view_query_field(field) for field in fields
    )


def get_data_view_queries_resource(collection, user):
    """Return DataViewQueries merged across the app-resource hierarchy."""
    resources = []
    for level in DIR_LEVELS:
        resource = get_app_resource_from_db(collection, user, level, 'DataViewQueries')
        if resource is None:
            resource = load_resource_at_level(collection, user, level, 'DataViewQueries')
        if resource is not None:
            resources.append(resource)

    if not resources:
        return None

    queries = {}
    for resource, _mimetype, _id in reversed(resources):
        try:
            data = json.loads(resource)
        except (TypeError, json.JSONDecodeError):
            continue
        if (
            not isinstance(data, dict)
            or data.get('version') != 1
            or not isinstance(data.get('queries'), dict)
        ):
            continue
        for key, value in data['queries'].items():
            if not _is_valid_data_view_query_definition(value):
                logger.warning('Ignoring malformed DataView query override for %s', key)
                continue
            queries[key] = value

    # Return the most-specific resource's metadata while exposing the merged
    # JSON payload to the client.
    _resource, mimetype, resource_id = resources[0]
    return json.dumps({'version': 1, 'queries': queries}), mimetype, resource_id

def get_usertype(user):
    return user and user.usertype and user.usertype.replace(' ', '').lower()

def load_resource_at_level(collection, user, level, resource_name):
    """Try to load a resource from the filesystem at a given
    level of the resource hierarchy.
    Returns the resource data and mimetype as a pair.
    """
    logger.info('looking in FS at level: %s', level)
    path = get_path_for_level(collection, user, level)
    if path is None: return None
    registry = load_registry(path)
    if registry is None: return None
    return load_resource(path, registry, resource_name)

def get_path_for_level(collection, user, level):
    """Build the filesystem path for a given resource level."""

    discipline_dir = None if collection is None else \
        DISCIPLINE_DIRS.get(collection.discipline.type, None)
    usertype = get_usertype(user)

    paths = {
        'UserType'  : (discipline_dir, usertype) if discipline_dir and usertype else None,
        'Discipline': (discipline_dir,)          if discipline_dir else None,
        'Common'    : ('common'      ,),
        'Backstop'  : ('backstop'    ,)}

    path = paths.get(level, None)
    if path:
        return os.path.join(settings.SPECIFY_CONFIG_DIR, *path)

def load_registry(path, registry_filename='app_resources.xml'):
    """Loads the registry file from a directory on the filesystem.
    The registry maps resource names to filename in the directory.
    """
    pathname = os.path.join(path, registry_filename)
    try:
        return ElementTree.parse(pathname)
    except OSError as e:
        if e.errno == errno.ENOENT: return None
        else: raise

def load_resource(path, registry, resource_name):
    """Try to load the named resource using the given directory
    and registry.
    Returns the resource data and mimetype as a pair.
    """
    resource = registry.find('file[@name=%s]' % quoteattr(resource_name))
    if resource is None: return None
    pathname = os.path.join(path, resource.attrib['file'])
    try:
        return open(pathname).read(), resource.attrib['mimetype'], None
    except OSError as e:
        if e.errno == errno.ENOENT: return None
        else: raise

def get_app_resource_from_db(collection, user, level, resource_name):
    """Try to get the named resource at a given level from the database.
    Returns the resource data and mimetype as a pair."""
    logger.info('looking in DB at level: %s', level)
    # The database structure mimics a filesystem.
    # Here we get the SpAppResourceDir for the given level.
    dirs = get_app_resource_dirs_for_level(collection, user, level)

    # The resource query can now be filtered on the
    # resource name and the containing SpAppResourceDir.
    filters = {
        'spappresource__name': resource_name,
        'spappresource__spappresourcedir__in': dirs
    }

    try:
        resource = Spappresourcedata.objects.get(**filters)
        return resource.data, resource.spappresource.mimetype, resource.spappresource.id
    except Spappresourcedata.MultipleObjectsReturned:
        logger.warning('found multiple appresources for %s', filters)
        resource = Spappresourcedata.objects.filter(**filters)[0]
        return resource.data, resource.spappresource.mimetype, resource.spappresource.id
    except Spappresourcedata.DoesNotExist:
        # The resource does not exist in the database at the given level.
        return None

# Defines which fields to ignore when looking up
IGNORE = {}

def get_app_resource_dirs_for_level(collection, user, level):
    """Returns a queryset of SpAppResourceDir that match the user/collection context
    at the given level of the hierarchy. In principle the queryset should represent
    a single row. The queryset is returned so that the django ORM can use it to
    build a IN clause when selecting the actual SpAppResource row, resulting in
    a single query to get the resource."""

    usertype = get_usertype(user) if user is not None else None
    discipline = collection.discipline if collection is not None else None

    # Define what the filters (WHERE clause) are for each level.
    filter_levels = {
        'Columns'    : ('ispersonal', 'usertype', 'collection', 'discipline'),
        'Personal'   : (True        , IGNORE , collection  , discipline)  ,
        'UserType'   : (False       , usertype  , collection  , discipline)  ,
        'Collection' : (False       , None      , collection  , discipline)  ,
        'Discipline' : (False       , None      , None        , discipline)  ,
        'Common'     : (False       , IGNORE  , None        , None)
    }

    if level not in filter_levels: return []

    # Pull out the column names and values for the given level.
    columns, values = filter_levels['Columns'], filter_levels[level]
    raw_filters = dict(list(zip(columns, values)))

    # At the user level, add a clause for the user column.
    if raw_filters['ispersonal']:
        if user is None: return []
        raw_filters['specifyuser'] = user

    filters = {key: value
               for (key, value) in raw_filters.items()
               if value != IGNORE}

    # Build the queryset.
    return Spappresourcedir.objects.filter(**filters)

def merge_formatters(custom_xml, default_xml):
    """Keep custom definitions while supplying required backstop ID formats."""
    
    custom_root = ElementTree.fromstring(custom_xml)
    default_root = ElementTree.fromstring(default_xml)
    
    # Custom resources override a table's ordinary formats. The named ID
    # formats are also needed by the shipped DwC-A templates for that table.
    required_formats = {'AgentIdentifier', 'DwCA AgentIdentifier', 'CollectorID', 'DeterminerID'}
    required_aggregators = {'AgentIdentifier', 'DwCA AgentIdentifier', 'Collector Identifiers', 'Determiner Identifiers'}
    custom_formats = custom_root.findall('format')
    custom_classes = {element.get('class') for element in custom_formats}
    custom_keys = {
        (element.get('class'), element.get('name')) for element in custom_formats
    }
    for element in default_root.findall('format'):
        class_name = element.get('class')
        key = (class_name, element.get('name'))
        if class_name and key not in custom_keys and (
            class_name not in custom_classes or element.get('name') in required_formats
        ):
            if class_name in custom_classes and element.get('default') is not None:
                element = copy.deepcopy(element)
                element.attrib.pop('default')
            custom_root.append(element)
            custom_keys.add(key)

    default_aggregators = default_root.find('aggregators')
    if default_aggregators is not None:
        custom_aggregators = custom_root.find('aggregators')
        existing = (
            {
                (element.get('class'), element.get('name'))
                for element in custom_aggregators.findall('aggregator')
            }
            if custom_aggregators is not None else set()
        )
        custom_default_classes = (
            {
                element.get('class')
                for element in custom_aggregators.findall('aggregator')
                if element.get('default') == 'true'
            }
            if custom_aggregators is not None else set()
        )
        for element in default_aggregators.findall('aggregator'):
            if element.get('name') not in required_aggregators or (
                element.get('class'), element.get('name')
            ) in existing:
                continue
            if custom_aggregators is None:
                custom_aggregators = ElementTree.SubElement(custom_root, 'aggregators')
            if (
                element.get('class') in custom_default_classes
                and element.get('default') is not None
            ):
                element = copy.deepcopy(element)
                element.attrib.pop('default')
            custom_aggregators.append(element)
            existing.add((element.get('class'), element.get('name')))
    
    # Convert the merged XML tree back to a string
    return ElementTree.tostring(custom_root, encoding='utf-8').decode('utf-8')


def merge_ui_formatters(custom_xml, default_xml):
    """Merge custom and default UIFormatters by format ``name``.

    Unlike DataObjFormatters (merged by ``class``), several UIFormatters can
    share the same datamodel class (e.g. multiple catalog-number formats on
    CollectionObject). Custom entries with the same name win; missing names
    are filled from the default/backstop resource.
    """

    custom_root = ElementTree.fromstring(custom_xml)
    default_root = ElementTree.fromstring(default_xml)

    custom_names = {
        format_elem.get('name')
        for format_elem in custom_root.findall('format')
        if format_elem.get('name')
    }

    for format_elem in default_root.findall('format'):
        name = format_elem.get('name')
        if name and name not in custom_names:
            custom_root.append(format_elem)
            custom_names.add(name)

    return ElementTree.tostring(custom_root, encoding='utf-8').decode('utf-8')
