import logging
from typing import Any, Dict
from collections.abc import Callable
import json
from django.db import transaction
from django.core.exceptions import FieldError, FieldDoesNotExist, ValidationError
from django.db.models import Model, F, Q, Subquery
from django.db.models.deletion import Collector
from django.http import (HttpResponseServerError, Http404)
from django.apps import apps

from specifyweb.backend.permissions.permissions import check_field_permissions, check_table_permissions
from specifyweb.backend.context.publishing_permissions import (
    ensure_no_publishing_cascade,
    ensure_publishing_access,
    filter_publishing_resources,
    validate_export_feed_data,
)
from specifyweb.backend.businessrules.exceptions import BusinessRuleException
from specifyweb.backend.workbench.upload.auditlog import auditlog
from specifyweb.specify import models
from specifyweb.specify.api.api_utils import objs_to_data_, CollectionPayload
from specifyweb.specify.utils.autonumbering import autonumber_and_save
from specifyweb.specify.api.exceptions import FilterError, InvalidResourceIdException, MissingVersionException, OrderByError, RecordSetException, StaleObjectException
from specifyweb.specify.utils.field_change_info import FieldChangeInfo
from specifyweb.specify.api.filter_by_col import filter_by_collection
from specifyweb.specify.models_utils.models_by_table_id import get_model_by_table_id
from specifyweb.specify.models_utils.relationships import get_recordset_info, get_related_or_none, handle_fk_fields, handle_to_many, is_dependent_field
from specifyweb.specify.utils.uiformatters import AutonumberOverflowException
from specifyweb.specify.api.validators import GetCollectionForm, cleanData, fld_change_info

logger = logging.getLogger(__name__)

ReadPermChecker = Callable[[Any], None]


def validate_app_resource_id(model, data, expected_id=None):
    if model not in (models.Spappresource, models.Spappresourcedata, models.Spappresourcedir):
        return
    for name, value in data.items():
        if name.lower() != model._meta.pk.name:
            continue
        if expected_id is None:
            if value is not None:
                raise InvalidResourceIdException("New application resources cannot specify an ID.")
            continue
        if type(value) not in (int, str):
            raise InvalidResourceIdException("Application resource IDs cannot be changed.")
        try:
            supplied_id = model._meta.pk.to_python(value)
        except ValidationError as exc:
            raise InvalidResourceIdException("Application resource IDs cannot be changed.") from exc
        if supplied_id != expected_id:
            raise InvalidResourceIdException("Application resource IDs cannot be changed.")


def validate_export_feed_object(obj, *, validate_existing_data=True):
    if isinstance(obj, models.Spappresource) and validate_existing_data:
        data_rows = obj.spappresourcedatas.all() if obj.pk else ()
        for data_row in data_rows:
            validate_export_feed_data(obj.name, data_row.data)
    elif isinstance(obj, models.Spappresourcedata) and validate_existing_data and obj.spappresource_id:
        validate_export_feed_data(obj.spappresource.name, obj.data)


def get_resource(name, id, checker: ReadPermChecker, recordsetid=None) -> dict:
    from specifyweb.specify.api.serializers import _obj_to_data

    """Return a dict of the fields from row 'id' in model 'name'.

    If given a recordset id, the data will be suplemented with
    data about the resource's relationship to the given record set.
    """
    obj = get_object_or_404(name, id=int(id))
    data = _obj_to_data(obj, checker)
    if recordsetid is not None:
        data['recordset_info'] = get_recordset_info(obj, recordsetid)
    return data

def create_obj(collection, agent, model, data: dict[str, Any], parent_obj=None, parent_relationship=None):
    """Create a new instance of 'model' and populate it with 'data'."""
    from specifyweb.backend.stored_queries.access import (
        QueryWriteDenied,
        ensure_query_write_access,
    )
    from specifyweb.backend.setup_tool.api import create_institution, create_division, create_discipline, create_collection
    from specifyweb.backend.setup_tool.utils import normalize_keys
    from specifyweb.backend.permissions.permissions import PermissionsException
    from specifyweb.backend.notifications.models import Message
    CREATE_MODEL_REDIRECTS: Dict[str, Callable[[dict], dict]] = {
        'institution': create_institution,
        'division': create_division,
        'discipline': create_discipline,
        'collection': create_collection,
    }
    
    logger.debug("creating %s with data: %s", model, data)
    if isinstance(model, str):
        model = get_model_or_404(model)

    validate_app_resource_id(model, data)

    # Redirect to a dedicated object creation function for the model
    model_name = model.__name__.lower()
    if model_name in CREATE_MODEL_REDIRECTS:
        if not agent.specifyuser.is_admin():
            raise PermissionsException("Specifyuser must be an instituion admin")
        check_table_permissions(collection, agent, model, "create")
        result = CREATE_MODEL_REDIRECTS[model_name](normalize_keys(data)) 
        if model_name == 'collection' and agent.specifyuser is not None:
            # Send notification to show that the collection is still being created.
            Message.objects.create(user_id=agent.specifyuser.id, content=json.dumps({
                'type': 'collection-creation-starting'
            }))
        return model.objects.filter(id=result[f'{model_name}_id']).first()

    data = cleanData(model, data, parent_relationship)
    obj = model()
    _, _, handle_remote_to_ones = handle_fk_fields(collection, agent, obj, data)
    set_fields_from_data(obj, data)
    ensure_publishing_access(agent.specifyuser, obj, include_directories=True, for_write=True)
    validate_export_feed_object(obj)
    if isinstance(obj, (models.Spquery, models.Spqueryfield)) and obj.pk is not None:
        raise QueryWriteDenied("New query definitions cannot specify an existing ID.")
    ensure_query_write_access(obj, agent.specifyuser_id)
    set_field_if_exists(obj, 'createdbyagent', agent)
    set_field_if_exists(obj, 'collectionmemberid', collection.id)
    try:
        autonumber_and_save(collection, agent.specifyuser, obj)
    except AutonumberOverflowException as e:
        logger.warn("autonumbering overflow: %s", e)

    if obj.id is not None: # was the object actually saved?
        check_table_permissions(collection, agent, obj, "create")
        auditlog.insert(obj, agent, parent_obj)

    handle_remote_to_ones(obj)
    handle_to_many(collection, agent, obj, data)
    validate_export_feed_object(obj)
    _handle_special_update_posts(obj)
    return obj


@transaction.atomic
def post_resource(collection, agent, name: str, data, recordsetid: int | None=None):
    """Create a new resource in the database.

    collection - the collection the client is logged into.
    agent - the agent associated with the specify user logged in.
    name - the model name of the resource to be created.
    data - a dict of the data for the resource to be created.
    recordsetid - created resource will be added to the given recordset (optional)
    """
    obj = create_obj(collection, agent, name, data)

    if recordsetid is not None:
        # add the resource to the record set
        Recordset = models.Recordset
        try:
            recordset = Recordset.objects.get(id=recordsetid)
        except Recordset.DoesNotExist as e:
            raise RecordSetException(e)

        if recordset.dbtableid != obj.specify_model.tableId:
            # the resource is not of the right kind to go in the recordset
            raise RecordSetException(
                "expected %s, got %s when adding object to recordset",
                (get_model_by_table_id(recordset.dbtableid), obj.__class__))

        recordset.recordsetitems.create(recordid=obj.id)
    return obj

def update_obj(collection, agent, name: str, id, version, data: dict[str, Any], parent_obj=None, parent_relationship=None):
    """Update the resource with 'id' in model named 'name' with given
    'data'.
    """
    from specifyweb.backend.stored_queries.access import (
        QueryWriteDenied,
        ensure_query_write_access,
    )

    obj = get_object_or_404(name, id=int(id))
    check_table_permissions(collection, agent, obj, "update")
    validate_app_resource_id(obj.__class__, data, obj.pk)
    ensure_publishing_access(agent.specifyuser, obj, include_directories=True, for_write=True)
    ensure_query_write_access(obj, agent.specifyuser_id)
    if isinstance(obj, models.Spqueryfield) and obj.query_id is None:
        raise QueryWriteDenied("Orphaned query fields cannot be updated.")

    original_name = getattr(obj, 'name', None)
    original_mimetype = getattr(obj, 'mimetype', None)
    original_data = getattr(obj, 'data', None)
    original_resource_id = getattr(obj, 'spappresource_id', None)
    data = cleanData(obj.__class__, data, parent_relationship)
    dependents_to_delete, fk_dirty, handle_remote_to_ones = handle_fk_fields(collection, agent, obj, data)
    dirty = fk_dirty + set_fields_from_data(obj, data)
    ensure_publishing_access(agent.specifyuser, obj, include_directories=True, for_write=True)
    validate_export_feed_object(
        obj,
        validate_existing_data=(
            (isinstance(obj, models.Spappresource) and (
                obj.name != original_name or obj.mimetype != original_mimetype
            ))
            or (isinstance(obj, models.Spappresourcedata) and (
                'data' in data or 'spappresource' in data or 'spappresource_id' in data
                or obj.data != original_data
                or obj.spappresource_id != original_resource_id
            ))
        ),
    )
    if isinstance(obj, (models.Spquery, models.Spqueryfield)) and obj.pk != int(id):
        raise QueryWriteDenied("Query definition IDs cannot be changed.")
    ensure_query_write_access(obj, agent.specifyuser_id)

    check_field_permissions(collection, agent, obj, [d['field_name'] for d in dirty], "update")

    if hasattr(obj, 'modifiedbyagent'):
        setattr(obj, 'modifiedbyagent', agent)

    data = _handle_special_update_priors(obj, data)
    bump_version(obj, version)
    obj.save(force_update=True)
    auditlog.update(obj, agent, parent_obj, dirty)
    deleter = make_default_deleter(collection=collection, agent=agent)
    for dep in dependents_to_delete:
        delete_obj(dep, deleter, parent_obj=obj, publishing_user=agent.specifyuser)
    handle_remote_to_ones(obj)
    handle_to_many(collection, agent, obj, data)
    _handle_special_update_posts(obj)
    return obj


def delete_obj(obj, deleter: Callable[[Any, Any], None] | None=None, version=None, parent_obj=None, clean_predelete=None, publishing_user=None) -> None:
    # need to delete dependent -to-one records
    # e.g. delete CollectionObjectAttribute when CollectionObject is deleted
    # but have to delete the referring record first
    dependents_to_delete = [_f for _f in (
        get_related_or_none(obj, field.name)
        for field in obj._meta.get_fields()
        if (field.many_to_one or field.one_to_one) and is_dependent_field(obj, field.name)
    ) if _f]

    if version is not None:
        bump_version(obj, version)

    if clean_predelete:
        clean_predelete(obj)
    
    if hasattr(obj, 'pre_constraints_delete'):
        obj.pre_constraints_delete()
    # Tree nodes are deleted through the database cascade when their parent is
    # deleted. Audit those descendants explicitly because Django's collector
    # does not invoke the API deleter for cascaded objects.
    model_fields = {field.name for field in obj._meta.get_fields()}
    is_tree_model = 'parent' in model_fields and 'rankid' in model_fields
    collector = None
    if (
        deleter
        and is_tree_model
    ):
        collector = Collector(using=obj._state.db)
        collector.collect([obj])
        descendants = {
            getattr(descendant, "id"): descendant
            for model, instances in collector.data.items()
            if model is obj.__class__
            for descendant in instances
            if getattr(descendant, "id") != obj.id
        }
        for queryset in collector.fast_deletes:
            if queryset.model is obj.__class__:
                descendants.update({getattr(descendant, "id"): descendant for descendant in queryset})
        for descendant in descendants.values():
            deleter(descendant, obj)
    if deleter:
        deleter(obj, parent_obj)

    if publishing_user is not None and not publishing_user.is_admin():
        if collector is None:
            collector = Collector(using=obj._state.db)
            collector.collect([obj])
        ensure_no_publishing_cascade(collector)

    obj.delete()

    # before delete obj, store dep id to avoid accessing deleted obj in recursive delete calls
    for dep in dependents_to_delete:
        dep_id = dep.id
        if dep_id is not None:
            delete_obj(dep, deleter, version, parent_obj=obj, clean_predelete=clean_predelete, publishing_user=publishing_user)

def update_or_create_resource(collection, agent, model, data, parent_obj, parent_relationship=None): 
    if 'id' in data: 
        return update_obj(collection, agent, 
                          model, data['id'], 
                          data['version'], data, 
                          parent_obj=parent_obj, parent_relationship=parent_relationship)
    else: 
        return create_obj(collection, agent, model, data, parent_obj=parent_obj, parent_relationship=parent_relationship)
    
def make_default_deleter(collection=None, agent=None):
    def _deleter(obj, parent_obj):
        if collection and agent:
            from specifyweb.backend.stored_queries.access import ensure_query_write_access

            check_table_permissions(collection, agent, obj, "delete")
            ensure_publishing_access(agent.specifyuser, obj, include_directories=True, for_write=True)
            ensure_query_write_access(obj, agent.specifyuser_id)
            auditlog.remove(obj, agent, parent_obj)
    return _deleter

def is_discipline(obj) -> bool:
    return getattr(getattr(obj, "_meta", None), "model_name", "") == "discipline"

def get_discipline_delete_guard_blockers(discipline) -> list[dict[str, Any]]:
    """
    Returns discipline blockers for deleting disciplines in the configuration tool.
    A discipline can be deleted only when it has no associated collections and no associated users.
    """
    if not is_discipline(discipline):
        return []

    collection_ids = sorted(discipline.collections.values_list("id", flat=True))

    blockers: list[dict[str, Any]] = []
    if collection_ids:
        blockers.append(
            {
                "table": "Collection",
                "field": "discipline",
                "ids": collection_ids,
            }
        )
        return blockers

    discipline_scoped_user_blockers = (
        (
            "Spappresourcedir",
            "specifyuser",
            sorted(
                models.Spappresourcedir.objects.filter(
                    discipline=discipline,
                    specifyuser__isnull=False,
                ).values_list("id", flat=True)
            ),
        ),
        (
            "Sptasksemaphore",
            "owner",
            sorted(
                models.Sptasksemaphore.objects.filter(
                    discipline=discipline,
                    owner__isnull=False,
                ).values_list("id", flat=True)
            ),
        ),
    )
    for table_name, field_name, blocker_ids in discipline_scoped_user_blockers:
        if blocker_ids:
            blockers.append(
                {
                    "table": table_name,
                    "field": field_name,
                    "ids": blocker_ids,
                }
            )
    return blockers

def _raw_delete_queryset(queryset) -> None:
    queryset._raw_delete(queryset.db)

def delete_discipline_owned_setup_data(obj) -> None:
    """
    Remove discipline-scoped setup/config rows in bulk before the final
    discipline delete so Django doesn't need to build one large collector graph.
    """
    if not is_discipline(obj):
        return

    from specifyweb.backend.businessrules.models import (
        UniquenessRule,
        UniquenessRuleField,
    )

    schema_ids = models.Spexportschema.objects.filter(
        discipline_id=obj.id
    ).values("id")
    export_item_ids = models.Spexportschemaitem.objects.filter(
        spexportschema_id__in=Subquery(schema_ids)
    ).values("id")
    _raw_delete_queryset(
        models.Spexportschemaitemmapping.objects.filter(
            exportschemaitem_id__in=Subquery(export_item_ids)
        )
    )
    _raw_delete_queryset(
        models.Spexportschema_exportmapping.objects.filter(
            spexportschema_id__in=Subquery(schema_ids)
        )
    )
    _raw_delete_queryset(
        models.Spexportschemaitem.objects.filter(
            spexportschema_id__in=Subquery(schema_ids)
        )
    )
    _raw_delete_queryset(models.Spexportschema.objects.filter(discipline_id=obj.id))

    container_ids = models.Splocalecontainer.objects.filter(
        discipline_id=obj.id
    ).values("id")
    item_ids = models.Splocalecontaineritem.objects.filter(
        container_id__in=Subquery(container_ids)
    ).values("id")
    _raw_delete_queryset(
        models.Splocaleitemstr.objects.filter(
            Q(containerdesc_id__in=Subquery(container_ids))
            | Q(containername_id__in=Subquery(container_ids))
            | Q(itemdesc_id__in=Subquery(item_ids))
            | Q(itemname_id__in=Subquery(item_ids))
        )
    )
    _raw_delete_queryset(
        models.Splocalecontaineritem.objects.filter(
            container_id__in=Subquery(container_ids)
        )
    )
    _raw_delete_queryset(models.Splocalecontainer.objects.filter(discipline_id=obj.id))

    rule_ids = UniquenessRule.objects.filter(discipline_id=obj.id).values("id")
    _raw_delete_queryset(
        UniquenessRuleField.objects.filter(
            uniquenessrule_id__in=Subquery(rule_ids)
        )
    )
    _raw_delete_queryset(UniquenessRule.objects.filter(discipline_id=obj.id))

    _raw_delete_queryset(models.Spappresourcedir.objects.filter(discipline_id=obj.id))
    _raw_delete_queryset(models.Sptasksemaphore.objects.filter(discipline_id=obj.id))
    _raw_delete_queryset(models.Autonumschdsp.objects.filter(discipline_id=obj.id))

def prepare_discipline_for_delete(obj) -> None:
    """
    Detach discipline owned tree defs and bulk delete discipline-scoped setup
    data before deletion so empty disciplines delete quickly.
    """
    if not is_discipline(obj):
        return

    for tree_def_model in (
        models.Geographytreedef,
        models.Geologictimeperiodtreedef,
        models.Lithostrattreedef,
        models.Taxontreedef,
        models.Tectonicunittreedef,
    ):
        tree_def_model.objects.filter(discipline_id=obj.id).update(discipline_id=None)

    delete_discipline_owned_setup_data(obj)

@transaction.atomic
def put_resource(collection, agent, name: str, id, version, data: dict[str, Any]):
    return update_obj(collection, agent, name, id, version, data)


def bump_version(obj, version) -> None:
    """Implements the optimistic locking mechanism.

    If the Django model resource 'obj' has a version field and it
    does not match 'version' which comes from the client, an
    OptimisticLockingException is raised. Otherwise the version
    is incremented.
    """
    # If the object has no version field, there's nothing to do.
    try:
        obj._meta.get_field('version')
    except FieldDoesNotExist:
        return

    try:
        version = int(version)
    except (ValueError, TypeError):
        raise MissingVersionException("%s object cannot be updated without version info" % obj.__class__.__name__)

    # Try to update a row with the PK and the version number we have.
    # If our version is stale, the rows updated will be 0.
    logger.info("Incrementing version of %s object %d from %d.", obj.__class__.__name__, obj.id, version)
    manager = obj.__class__._base_manager
    updated = manager.filter(pk=obj.pk, version=version).update(version=version+1)
    if not updated:
        if obj._meta.model_name in {'collectionobjectgroupjoin'}:
            return # TODO: temporary solution to allow for multiple updates to the same cojo object
        raise StaleObjectException("%s object %d is out of date" % (obj.__class__.__name__, obj.id))
    obj.version = version + 1

def set_fields_from_data(obj: Model, data: dict[str, Any]) -> list[FieldChangeInfo]:
     from specifyweb.specify.api.serializers import prepare_value

     """Where 'obj' is a Django model instance and 'data' is a dict,
     set all fields provided by data that are not related object fields.
     """
     dirty_flds = []
     for field_name, val in list(data.items()):
         field = obj._meta.get_field(field_name)
         if not field.is_relation:
             fld_change = fld_change_info(obj, field, val)
             if fld_change is not None:
                 dirty_flds.append(fld_change)
             setattr(obj, field_name, prepare_value(field, val))
     return dirty_flds

def set_field_if_exists(obj, field: str, value) -> None:
    """Where 'obj' is a Django model instance, a resource object, check
    if a field named 'field' exists and set it to 'value' if so. Do nothing otherwise.
    """
    try:
        f = obj._meta.get_field(field)
    except FieldDoesNotExist:
        return

    if f.concrete:
        setattr(obj, field, value)

def get_object_or_404(model, *args, **kwargs):
    """A version of get_object_or_404 that can accept a model name
    in place of the model class."""
    from django.shortcuts import get_object_or_404 as get_object

    if isinstance(model, str):
        model = get_model_or_404(model)
    return get_object(model, *args, **kwargs)

def get_model_or_404(name: str):
    """Lookup a specify model by name. Raise Http404 if not found."""
    try:
        return strict_get_model(name)
    except AttributeError as e:
        raise Http404(e)
    
def strict_get_model(name: str, apps = apps):
    """Fetch an ORM model from the module dynamically so that
    the typechecker doesn't complain.
    """
    model_name = name.capitalize()
    name = name.lower()
    try:
        return getattr(models, model_name)
    except AttributeError as e:
        for app in apps.get_app_configs():
            for model in app.get_models():
                if (model._meta.model_name == name
                        and hasattr(model, 'specify_model')):
                    return model
        # REFACTOR: consider raising a Table/Model DoesNotExist Error here
        # instead?
        raise e

def get_model(name: str, apps=apps): 
    try: 
        return strict_get_model(name, apps)
    except AttributeError: 
        return None
    
def _handle_special_update_posts(obj):
    from specifyweb.backend.interactions.cog_preps import enforce_interaction_sibling_prep_max_count
    enforce_interaction_sibling_prep_max_count(obj)

def _handle_special_update_priors(obj, data):
    from specifyweb.backend.interactions.cog_preps import (
        modify_update_of_interaction_sibling_preps,
        modify_update_of_loan_return_sibling_preps,
    )
    data = modify_update_of_interaction_sibling_preps(obj, data)
    data = modify_update_of_loan_return_sibling_preps(obj, data)
    return data

@transaction.atomic
def delete_resource(collection, agent, name, id, version) -> None:
    """Delete the resource with 'id' and model named 'name' with optimistic
    locking 'version'.
    """
    obj = get_object_or_404(name, id=int(id))
    if is_discipline(obj):
        guard_blockers = get_discipline_delete_guard_blockers(obj)
        if guard_blockers:
            raise BusinessRuleException(
                "Discipline cannot be deleted while it has associated users or collections."
            )
        clean_predelete = prepare_discipline_for_delete
    else:
        clean_predelete = None

    return delete_obj(
        obj,
        make_default_deleter(collection, agent),
        version,
        clean_predelete=clean_predelete,
        publishing_user=agent.specifyuser,
    )

def get_collection(
    logged_in_collection,
    model,
    checker: ReadPermChecker,
    control_params=GetCollectionForm.defaults,
    params={},
    query_user_id: int | None = None,
    query_collection_id: int | None = None,
    resource_user=None,
    resource_is_admin=None,
) -> CollectionPayload:
    """Return filtered, paginated resources.

    For queries, query_folder_section restricts the current user's organization.
    Omit query_folder_id for the main list, or supply a folder ID for its contents.
    query_favorites=true shows all visible favorites belonging to the current user.
    query_archive=true shows owned archived queries; false excludes personal archives.
    query_sharing=owned includes all owned queries regardless of sharing state.
    query_sharing=all_shared includes owned shares and shares visible to the recipient.
    Without these parameters, existing collection behavior is unchanged.
    """
    from specifyweb.specify.api.serializers import _obj_to_data

    if isinstance(model, str):
        model = get_model_or_404(model)

    folder_memberships = None
    folder_id = None
    favorites = None
    archives = None
    show_archive = False
    sharing = None
    if model._meta.model_name == 'spquery' and 'query_sharing' in params:
        sharing = params.get('query_sharing')
        if query_user_id is None or sharing not in ('personal', 'sharing', 'shared', 'owned', 'all_shared'):
            raise FilterError('query_sharing requires a valid section and current user.')
        params = {key: value for key, value in params.items() if key != 'query_sharing'}
    if model._meta.model_name == 'spquery' and 'query_archive' in params:
        from specifyweb.backend.stored_queries.models import QueryArchive

        archive_value = params.get('query_archive')
        if query_user_id is None or archive_value not in ('true', 'false'):
            raise FilterError('query_archive must be true or false and requires the current user.')
        archives = QueryArchive.objects.filter(owner_id=query_user_id)
        show_archive = archive_value == 'true'
        params = {key: value for key, value in params.items() if key != 'query_archive'}
    if model._meta.model_name == 'spquery' and 'query_favorites' in params:
        from specifyweb.backend.stored_queries.models import QueryFavorite

        if query_user_id is None or params.get('query_favorites') != 'true':
            raise FilterError('query_favorites must be true and requires the current user.')
        favorites = QueryFavorite.objects.filter(owner_id=query_user_id)
        params = {key: value for key, value in params.items() if key != 'query_favorites'}
    if model._meta.model_name == 'spquery' and (
        'query_folder_section' in params or 'query_folder_id' in params
    ):
        from specifyweb.backend.stored_queries.models import (
            QueryFolder, QueryFolderMembership,
        )

        section = params.get('query_folder_section')
        folder_id = params.get('query_folder_id')
        if query_user_id is None or section not in QueryFolder.Section.values:
            raise FilterError('A valid query_folder_section and current user are required.')
        folder_memberships = QueryFolderMembership.objects.filter(
            owner_id=query_user_id, section=section
        )
        if folder_id is not None:
            if (
                not isinstance(folder_id, str)
                or not folder_id.isdecimal()
                or int(folder_id) < 1
            ):
                raise FilterError('query_folder_id must be a positive integer.')
            selected_id = int(folder_id)
            if QueryFolder.objects.filter(
                pk=selected_id, owner_id=query_user_id, section=section
            ).exists():
                folder_memberships = folder_memberships.filter(folder_id=selected_id)
            else:
                from specifyweb.backend.stored_queries.access import received_query_folders

                received = (
                    received_query_folders(query_user_id, query_collection_id).get(selected_id)
                    if section == QueryFolder.Section.SHARED else None
                )
                if received is None:
                    raise FilterError('The folder is not available in this query section.')
                folder, root = received
                folder_memberships = QueryFolderMembership.objects.filter(
                    folder=folder, sharing_folder=root, owner_id=folder.owner_id,
                    section=QueryFolder.Section.PERSONAL, query__specifyuser_id=folder.owner_id,
                )
        params = {
            key: value for key, value in params.items()
            if key not in ('query_folder_section', 'query_folder_id')
        }

    objs = apply_filters(logged_in_collection, params, model, control_params)
    if resource_user is not None:
        objs = filter_publishing_resources(objs, resource_user, is_admin=resource_is_admin)
    if query_user_id is not None and model._meta.model_name == 'spqueryfield':
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        visible_queries = filter_queries_for_user(models.Spquery.objects.all(), query_user_id, query_collection_id)
        objs = objs.filter(query__in=visible_queries)
    elif query_user_id is not None and model._meta.model_name == 'spquery':
        from specifyweb.backend.stored_queries.access import filter_queries_for_user

        visible_queries = filter_queries_for_user(models.Spquery.objects.all(), query_user_id, query_collection_id)
        objs = objs.filter(id__in=visible_queries).distinct()

    if sharing is not None:
        from specifyweb.backend.stored_queries.access import shared_query_ids

        grants, groups = shared_query_ids()
        shared = Q(pk__in=grants) | Q(pk__in=groups)
        if sharing == 'owned':
            objs = objs.filter(specifyuser_id=query_user_id)
        elif sharing == 'personal':
            objs = objs.filter(specifyuser_id=query_user_id)
            objs = (
                objs.filter(~shared | Q(pk__in=groups))
                if folder_id is not None
                else objs.exclude(shared)
            )
        elif sharing == 'sharing':
            objs = objs.filter(specifyuser_id=query_user_id).filter(shared)
        elif sharing == 'all_shared':
            objs = objs.filter(shared)
        else:
            objs = objs.exclude(specifyuser_id=query_user_id)

    if archives is not None:
        archived_ids = archives.values('query_id')
        objs = (
            objs.filter(id__in=archived_ids, specifyuser_id=query_user_id)
            if show_archive
            else objs.exclude(id__in=archived_ids)
        )
    if favorites is not None:
        objs = objs.filter(id__in=favorites.values('query_id'))
    if folder_memberships is not None:
        # Apply organization before counting/pagination, without changing query visibility.
        query_ids = folder_memberships.values('query_id')
        objs = (
            objs.exclude(id__in=query_ids)
            if folder_id is None
            else objs.filter(id__in=query_ids)
        )

    try:
        return objs_to_data_(objs, objs.count(), lambda o: _obj_to_data(o, checker), control_params['offset'], control_params['limit'])
    except FieldError as e:
        raise OrderByError(e)
    
def apply_filters(logged_in_collection, params, model, control_params=GetCollectionForm.defaults):
    filters = {}

    if isinstance(model, str):
        model = get_model_or_404(model)

    for param, val in list(params.items()):
        if param in control_params:
            # filter out control parameters
            continue

        if param.endswith('__isnull'):
            val = {
                'true': True,
                'false': False
            }.get(val.lower(), val)
        elif param.endswith('__in') or param.endswith('__range'):
            # this is a bit kludgy
            val = val.split(',')
        elif isinstance(val, str) and val.lower() in ("true", "false"):
            val = val.lower() == "true"

        filters.update({param: val})

    if control_params['filterchronostrat'] == True:
        # Filter out invalid chronostrats
        filters.update({
            'startperiod__isnull': False,
            'endperiod__isnull': False,
            'startperiod__gte': F('endperiod')
        })

    try:
        objs = model.objects.filter(**filters)
    except (ValueError, FieldError) as e:
        raise FilterError(e)

    if control_params['domainfilter'] == 'true':
        objs = filter_by_collection(objs, logged_in_collection)
    if control_params['orderby']:
        try:
            fields = control_params['orderby'].split(',')
            objs = objs.order_by(*fields)
        except FieldError as e:
            raise OrderByError(e)

    return objs
