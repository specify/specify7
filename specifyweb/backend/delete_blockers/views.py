import json

from django import http
from django.db import router, transaction
from django.db.models.deletion import Collector
from django.db.models import ForeignKey

from specifyweb.middleware.general import require_http_methods
from specifyweb.specify.api.crud import (
    get_discipline_delete_guard_blockers,
    get_object_or_404,
    prepare_discipline_for_delete,
)
from specifyweb.specify.api.serializers import toJson
from specifyweb.specify.models_utils.relationships import is_dependent_field_collection
from specifyweb.specify.views import login_maybe_required

from specifyweb.backend.businessrules.rules.attachment_rules import (
    attachment_tables,
    get_jointable_model,
)
from specifyweb.backend.delete_blockers.validators import DeleteBlockerRequestForm
from specifyweb.backend.delete_blockers.filter import DeleteBlockerFilters
from specifyweb.backend.permissions.permissions import enforce, has_table_permission
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from specifyweb.specify.models import Attachment, protect_with_blockers
from specifyweb.specify.models_utils.models_by_table_id import get_model_by_table_id


@login_maybe_required
@require_http_methods(['GET', 'HEAD'])
def old_delete_blockers(request, model, id):
    """Returns a JSON list of fields on <model> that point to related
    resources which prevent the resource <id> of that model from being
    deleted.
    """
    # limit = request.GET["limit"]
    # depth_limit = request.GET["depthLimit"]

    obj = get_object_or_404(model, id=int(id))
    using = router.db_for_write(obj.__class__, instance=obj)

    if obj._meta.model_name == 'discipline':  # Special case for discipline
        guard_blockers = get_discipline_delete_guard_blockers(obj)
        if guard_blockers:
            result = guard_blockers
        else:
            # Try pre-delete discipline tree detaching
            with transaction.atomic(using=using):
                prepare_discipline_for_delete(obj)
                result = _collect_delete_blockers(obj, using)
                transaction.set_rollback(True, using=using)
    else:
        # Standard delete blockers behavior
        result = _collect_delete_blockers(obj, using)

    return http.HttpResponse(toJson(result), content_type='application/json')


@login_maybe_required
@require_http_methods(['GET', 'POST'])
def delete_blockers(request: http.HttpRequest, model: str, id: int):
    obj = get_object_or_404(model, id=int(id))

    if request.method == "POST":
        request_data = json.loads(request.body)
    else:
        request_data = request.GET


    request_filters = DeleteBlockerRequestForm(request_data)
    if not request_filters.is_valid():
        return http.HttpResponseBadRequest(
            toJson(request_filters.errors), content_type='application/json'
        )

    blocker_fetcher = DeleteBlockerFilters.from_json(obj, json=request_filters.cleaned_data)
    blocked, deferred = blocker_fetcher.fetch()
    result = {
        "results": blocked,
        "next": deferred
    }
    return http.JsonResponse(result)

@login_maybe_required
@require_http_methods(['GET', 'POST'])
def count_blockers(request: http.HttpRequest, model: str, id: int):
    obj = get_object_or_404(model, id=int(id))

    delete_block_fetcher = DeleteBlockerFilters(obj, count_only=True)
    result = delete_block_fetcher.count()
    return http.JsonResponse(result)

def _collect_delete_blockers(obj, using) -> list[dict]:
    collector = _deletion_collector([obj], using)
    return [
        _serialize_delete_blocker(field, refs)
        for field, refs in collector.delete_blockers
    ]


class _BulkPreviewCollector(Collector):
    known_blockers: set[str] | None = None
    lock_related = False

    def related_rows(self, queryset):
        # The worker locks each level before checking its children.
        return queryset.select_for_update() if self.lock_related else queryset

    def related_objects(self, related_model, related_fields, objs):
        if (
            self.known_blockers is None or len(related_fields) != 1
            or related_fields[0].remote_field.on_delete is not protect_with_blockers
        ):
            return self.related_rows(super().related_objects(related_model, related_fields, objs))

        # Skip tables found in earlier batches. Through tables still need a
        # row to identify the other end of the relationship.
        if hasattr(related_model, 'specify_model') and related_model.__name__ in self.known_blockers:
            return related_model._base_manager.none()
        return super().related_objects(related_model, related_fields, objs)[:1]


def _deletion_collector(objects, using, *, known_blockers=None, lock=False):
    if known_blockers is None:
        collector = Collector(using=using)
    else:
        collector = _BulkPreviewCollector(using=using)
        collector.known_blockers = known_blockers
        collector.lock_related = lock
    collector.delete_blockers = []
    collector.collect(objects)
    return collector


def _collect_to_one_dependents(collector, objects, collection):
    """Mirror delete_obj's explicit deletes, loading each relationship in bulk."""
    model = type(objects[0])
    for field in model._meta.get_fields():
        if not (field.many_to_one or field.one_to_one):
            continue
        if not is_dependent_field_collection(collection, model, field.name):
            continue
        related = field.related_model
        targets = collector.related_rows(related.objects.using(collector.using))
        if field.concrete:
            ids = {getattr(obj, field.attname) for obj in objects} - {None}
            ids.difference_update(obj.pk for obj in collector.data.get(related, ()))
            dependents = list(targets.filter(pk__in=ids))
        else:
            # A reverse one-to-one stores the key on the dependent. Even a
            # join already collected by Django needs delete_obj's permission check.
            dependents = list(targets.filter(**{f"{field.field.name}__in": objects}))
        if dependents:
            yield related.specify_model.name
            collector.collect(dependents)
            yield from _collect_to_one_dependents(collector, dependents, collection)


def _deleted_attachment_ids(collector) -> set[int]:
    """Preview attachment_jointable_deletion without running file deletion hooks."""
    ids = {
        link.attachment_id
        for model, links in collector.data.items()
        if model in attachment_tables and model is not Spdatasetattachment
        for link in links
    }
    if ids:
        retained = Spdatasetattachment.objects.using(collector.using).filter(attachment_id__in=ids)
        ids.difference_update(collector.related_rows(retained).values_list('attachment_id', flat=True))

    dataset_links = collector.data.get(Spdatasetattachment, ())
    if dataset_links:
        files = Attachment.objects.using(collector.using).filter(
            pk__in=[link.attachment_id for link in dataset_links]
        )
        by_table: dict[int, set[int]] = {}
        for pk, table_id in collector.related_rows(files).values_list('pk', 'tableid'):
            by_table.setdefault(table_id, set()).add(pk)
        for table_id, file_ids in by_table.items():
            owner = get_model_by_table_id(table_id)
            if owner is not Spdataset:
                links = get_jointable_model(owner)
                retained = links.objects.using(collector.using).filter(attachment_id__in=file_ids)
                file_ids.difference_update(collector.related_rows(retained).values_list('attachment_id', flat=True))
            ids.update(file_ids)
    return ids


def collect_delete_impact(
    objects, using, collection, user, related_ids, *, known_blockers: set[str], lock=False
) -> set[str]:
    """Return blocking tables and accumulate distinct cascade IDs across batches."""
    collector = _deletion_collector(objects, using, known_blockers=known_blockers, lock=lock)
    if collector.delete_blockers:
        return {
            _serialize_delete_blocker(field, refs)['table']
            for field, refs in collector.delete_blockers
        }

    # Shared dependents can only be detected by checking all their references.
    collector.known_blockers = None
    # delete_obj checks permissions on explicit deletes, including to-one
    # dependents. Django's own cascades do not require a separate grant.
    explicit_tables = set(_collect_to_one_dependents(collector, objects, collection))
    blockers: set[str] = set()
    if lock:
        enforce(collection, user, [f'/table/{name.lower()}' for name in explicit_tables], 'delete')
    else:
        blockers = {
            name for name in explicit_tables
            if not has_table_permission(collection.id, user.id, name, 'delete')
        }
    # Tags and metadata can protect the file even when its link can be removed.
    if attachment_ids := _deleted_attachment_ids(collector):
        files = Attachment.objects.using(using).filter(pk__in=attachment_ids)
        collector.collect(collector.related_rows(files))

    # The worker deletes each parent before its dependent. A second parent
    # still protects a shared dependent even when both parents were selected.
    for field, refs in collector.delete_blockers:
        shared = len({getattr(obj, field.attname) for obj in refs}) < len(refs)
        if shared or any(obj not in collector.data.get(type(obj), ()) for obj in refs):
            blockers.add(_serialize_delete_blocker(field, refs)['table'])
    if blockers or known_blockers:
        return blockers

    for model, instances in collector.data.items():
        if hasattr(model, 'specify_model'):
            related_ids[model.specify_model.name].update(obj.pk for obj in instances)
    for queryset in collector.fast_deletes:
        if hasattr(queryset.model, 'specify_model'):
            related_ids[queryset.model.specify_model.name].update(
                queryset.values_list('pk', flat=True)
            )
    return set()


def _serialize_delete_blocker(field, sub_objs) -> dict:
    normalized = _normalize_many_to_many_blocker(field, sub_objs)
    if normalized is not None:
        return normalized

    return {
        'table': sub_objs[0].__class__.__name__,
        'field': field.name,
        'ids': [sub_obj.id for sub_obj in sub_objs]
    }


def _normalize_many_to_many_blocker(field, sub_objs) -> dict | None:
    through_model = sub_objs[0].__class__
    if hasattr(through_model, 'specify_model'):
        return None

    foreign_keys = [
        model_field
        for model_field in through_model._meta.fields
        if isinstance(model_field, ForeignKey)
    ]
    if len(foreign_keys) != 2:
        return None

    other_field = next(
        (
            model_field
            for model_field in foreign_keys
            if model_field.name != field.name
        ),
        None,
    )
    if other_field is None:
        return None

    other_model = other_field.related_model
    if not hasattr(other_model, 'specify_model'):
        return None

    relationship = next(
        (
            relationship
            for relationship in other_model.specify_model.relationships
            if getattr(relationship, 'through_model', None) == through_model.__name__
            and getattr(relationship, 'through_field', None) == other_field.name
        ),
        None,
    )
    if relationship is None:
        return None

    return {
        'table': other_model.specify_model.name,
        'field': relationship.name,
        'ids': [getattr(sub_obj, other_field.attname) for sub_obj in sub_objs],
    }
