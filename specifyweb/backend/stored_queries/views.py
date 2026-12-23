import hashlib
import json
import logging
import re
from collections import defaultdict
from datetime import datetime
from threading import Thread

from django.core.exceptions import BadRequest
from django.http import HttpResponse, HttpResponseBadRequest, HttpResponseForbidden, \
    HttpResponseRedirect, JsonResponse, HttpRequest, Http404
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from specifyweb.middleware.general import require_GET
from specifyweb.backend.context.publishing_permissions import publishing_resource_ids
from specifyweb.backend.stats.coordination import (
    StatisticsBusy, busy_response, run_statistics_query, statistics_result,
)
from specifyweb.backend.stored_queries.batch_edit import run_batch_edit
from specifyweb.backend.stored_queries.access import (
    ensure_query_access, ensure_query_write_access, filter_queries_for_user,
    query_is_shared, received_query_folders, shared_query_ids,
)
from specifyweb.specify.models_utils.models_by_table_id import model_names_by_table_id
from specifyweb.specify.api.serializers import toJson, uri_for_model
from specifyweb.specify.datamodel import datamodel
from . import models
from .execution import execute, run_ephemeral_query, do_export, recordset
from .permissions import QueryBuilderPt
from .queryfield import QueryField, fields_from_json
from .selection import parse_selection
from specifyweb.backend.permissions.permissions import \
    check_permission_targets, check_table_permissions, query_pt
from specifyweb.specify.models import Collection, Recordset, Recordsetitem, \
    Loanreturnpreparation, Loanpreparation, Loan, Specifyuser, Spquery, Spappresourcedata
from specifyweb.specify.views import HttpResponseConflict, login_maybe_required
from .execution import execute, run_ephemeral_query, do_export, recordset, \
    return_loan_preps as rlp, get_query_tables


logger = logging.getLogger(__name__)


def folder_appearance(data):
    icon = data.get('icon')
    color = data.get('iconColor')
    if icon is not None and (
        not isinstance(icon, str) or len(icon) > 256 or not re.fullmatch(
            r'svg:[A-Za-z0-9]+',
            icon,
        )
    ):
        return None
    if color is not None and (
        not isinstance(color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', color)
    ):
        return None
    return icon, color


def folder_json(folder):
    return {
        'id': folder.id,
        'name': folder.name,
        'parentId': folder.parent_id,
        'section': folder.section,
        **({'icon': folder.icon} if folder.icon is not None else {}),
        **({'iconColor': folder.icon_color} if folder.icon_color is not None else {}),
    }


@require_http_methods(['GET', 'POST'])
@login_maybe_required
@never_cache
def query_folders(request: HttpRequest) -> JsonResponse | HttpResponseBadRequest:
    """List the user's folders or create one; omitted sections default to personal."""
    check_table_permissions(
        request.specify_collection,
        request.specify_user_agent,
        Spquery,
        'read' if request.method == 'GET' else 'create',
    )
    if request.method == 'GET':
        from .folder_sharing import QueryFolderOwnershipPT, folder_sharing_permissions, sharing_scope_names
        folders = list(models.QueryFolder.objects.filter(
            owner=request.specify_user
        ).order_by('name', 'id'))
        received = received_query_folders(request.specify_user.id, request.specify_collection.id)
        owner_names = {}
        if received:
            owner_names = dict(Specifyuser.objects.filter(
                pk__in={root.owner_id for _, root in received.values()}
            ).values_list('pk', 'name'))
        scope_names = sharing_scope_names(folders + [folder for folder, _ in received.values()])
        return JsonResponse(
            {
                'sharingPermissions': folder_sharing_permissions(request.specify_user.id),
                'canTransferFolderOwnership': query_pt(
                    None, request.specify_user.id, QueryFolderOwnershipPT.transfer
                ).allowed,
                'queryFolders': {
                    f'{section}:{query_id}': folder_id
                    for section, query_id, folder_id in models.QueryFolderMembership.objects.filter(
                        owner=request.specify_user
                    ).values_list('section', 'query_id', 'folder_id')
                },
                'folders': [
                    {
                        **folder_json(folder),
                        **({'sharingGroup': folder.sharing_group} if folder.sharing_group else {}),
                        **(
                            {
                                'sharingScopeId': folder.sharing_scope_id,
                                'sharingScopeName': scope_names.get(
                                    (folder.sharing_group, folder.sharing_scope_id)
                                ),
                            }
                            if folder.sharing_group and folder.sharing_scope_id is not None
                            else {}
                        ),
                    }
                    for folder in folders
                ] + [
                    {
                        **folder_json(folder),
                        'section': models.QueryFolder.Section.SHARED,
                        'parentId': None if folder.id == root.id else folder.parent_id,
                        'isReceived': True,
                        **({'ownerName': owner_names[folder.owner_id]} if folder.owner_id in owner_names else {}),
                        **({
                            'sharingGroup': root.sharing_group,
                            'sharingScopeId': root.sharing_scope_id,
                            'sharingScopeName': scope_names.get(
                                (root.sharing_group, root.sharing_scope_id)
                            ),
                        } if folder.id == root.id else {}),
                    }
                    for folder, root in received.values()
                ]
            }
        )

    try:
        data = json.loads(request.body)
    except ValueError:
        return HttpResponseBadRequest('Request body must contain valid JSON.')

    if not isinstance(data, dict):
        return HttpResponseBadRequest('Request body must be a JSON object.')

    section = data.get('section', 'personal')
    if not isinstance(section, str) or section not in models.QueryFolder.Section.values:
        return HttpResponseBadRequest(
            'section must be personal, sharing, or shared.'
        )

    name = data.get('name')
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 256:
        return HttpResponseBadRequest(
            'Folder name must contain 1 to 256 characters.'
        )
    appearance = folder_appearance(data)
    if appearance is None:
        return HttpResponseBadRequest('Invalid folder icon or icon color.')

    parent_id = data.get('parentId')
    if parent_id is not None and (type(parent_id) is not int or parent_id < 1):
        return HttpResponseBadRequest(
            'parentId must be a positive integer or null.'
        )

    with transaction.atomic():
        Specifyuser.objects.select_for_update().get(pk=request.specify_user.id)
        parent = None
        if parent_id is not None:
            parent = models.QueryFolder.objects.filter(
                id=parent_id, owner=request.specify_user, section=section
            ).first()
            if parent is None:
                return HttpResponseBadRequest(
                    'parentId must reference a folder belonging to the current user '
                    'in the same query section.'
                )

        folder = models.QueryFolder.objects.create(
            name=name.strip(),
            parent=parent,
            owner=request.specify_user,
            section=section,
            icon=appearance[0],
            icon_color=appearance[1],
        )
    return JsonResponse(folder_json(folder), status=201)


def move_overwrite_conflict(grants, data, destination, sharing_folder, *, single_query=False):
    """Compare the reviewed audience while the owner and affected queries are locked."""
    recipients = list(grants.order_by('query_id', 'recipient_id').values_list(
        'query_id', 'recipient_id'
    ))
    # Only single-query moves can review recipients in the sharing dialog.
    if single_query and data.get('overwrite') is True and 'reviewedRecipientIds' in data:
        reviewed = data['reviewedRecipientIds']
        if (isinstance(reviewed, list) and all(type(pk) is int for pk in reviewed)
                and sorted(reviewed) == [recipient for _, recipient in recipients]):
            return None
        return HttpResponseConflict('Review the current query recipients.')
    expected = data.get('overwriteRevision')
    if not recipients and expected is None:
        return None
    state = (destination.pk, sharing_folder.pk, sharing_folder.sharing_group,
             sharing_folder.sharing_scope_id, recipients)
    revision = hashlib.sha256(json.dumps(state).encode()).hexdigest()
    if data.get('overwrite') is True and expected == revision:
        return None
    response = HttpResponseConflict('Review the current query sharing before overwriting it.')
    response['X-Overwrite-Revision'] = revision
    return response


@require_http_methods(['PUT'])
@login_maybe_required
@never_cache
def edit_query_folder(request: HttpRequest, id: int) -> HttpResponse:
    from django.db.models import F
    from specifyweb.backend.permissions.models import SpqueryShare
    from .folder_sharing import can_share_folder, descendants, exclude_archived_memberships, sharing_ancestor

    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    try:
        data = json.loads(request.body)
    except ValueError:
        return HttpResponseBadRequest('Request body must contain valid JSON.')
    if not isinstance(data, dict):
        return HttpResponseBadRequest('Request body must be a JSON object.')
    name = data.get('name')
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 256:
        return HttpResponseBadRequest('Folder name must contain 1 to 256 characters.')
    appearance = folder_appearance(data)
    if appearance is None:
        return HttpResponseBadRequest('Invalid folder icon or icon color.')
    parent_id = data.get('parentId')
    if parent_id is not None and (type(parent_id) is not int or parent_id < 1):
        return HttpResponseBadRequest('parentId must be a positive integer or null.')

    actor = request.specify_user
    with transaction.atomic():
        candidates = models.QueryFolder.objects.all()
        if not actor.is_admin():
            candidates = candidates.filter(owner=actor)
        owner_id = get_object_or_404(candidates.only('owner_id'), pk=id).owner_id
        Specifyuser.objects.select_for_update().get(pk=owner_id)
        folder = get_object_or_404(candidates, pk=id, owner_id=owner_id)
        if owner_id != actor.id:
            if id not in received_query_folders(actor.id, request.specify_collection.id):
                return HttpResponse(status=404)
            folder.name = name.strip()
            folder.icon, folder.icon_color = appearance
            folder.save(update_fields=['name', 'icon', 'icon_color', 'timestampmodified'])
            return JsonResponse(folder_json(folder))

        folders = list(models.QueryFolder.objects.filter(
            owner=request.specify_user, section=folder.section
        ))
        parent_changed = parent_id != folder.parent_id
        subtree = descendants(folders, folder.id) if parent_changed else {folder.id}
        parent = next((item for item in folders if item.id == parent_id), None)
        if parent_id is not None and (parent is None or parent_id in subtree):
            return HttpResponseBadRequest(
                'parentId must reference a different folder in the same section outside this folder.'
            )
        if folder.section == models.QueryFolder.Section.PERSONAL and parent_changed:
            old_parent = next((item for item in folders if item.id == folder.parent_id), None)
            old_sharing = sharing_ancestor(folders, old_parent)
            new_sharing = sharing_ancestor(folders, parent)
            if new_sharing is not None and any(
                item.id in subtree and item.sharing_group is not None for item in folders
            ):
                return HttpResponseConflict('An ancestor or descendant folder is already shared.')
            old_id = old_sharing.id if old_sharing else None
            new_id = new_sharing.id if new_sharing else None
            sharing_changes = old_id != new_id
            confirmed = data.get('confirmSharing') is True
            if sharing_changes and new_sharing is not None and not can_share_folder(
                request.specify_user.id, new_sharing.sharing_group, new_sharing.sharing_scope_id
            ):
                return HttpResponseForbidden('You cannot share query folders with this audience.')
            if (sharing_changes or confirmed) and (
                not confirmed
                or data.get('previousSharingId') != old_id
                or data.get('newSharingId') != new_id
                or data.get('previousSharingGroup') != (old_sharing.sharing_group if old_sharing else None)
                or data.get('previousSharingScopeId') != (old_sharing.sharing_scope_id if old_sharing else None)
                or data.get('newSharingGroup') != (new_sharing.sharing_group if new_sharing else None)
                or data.get('newSharingScopeId') != (new_sharing.sharing_scope_id if new_sharing else None)
            ):
                return HttpResponseConflict('Folder sharing changes must be confirmed.')
            if sharing_changes:
                memberships = models.QueryFolderMembership.objects.filter(
                    owner=request.specify_user, section=folder.section,
                    folder_id__in=subtree, sharing_folder_id=old_id,
                    query__specifyuser=request.specify_user,
                )
                # Lock first so an archive cannot race the sharing decision.
                list(Spquery.objects.filter(
                    pk__in=memberships.values('query_id')
                ).order_by('pk').select_for_update())
                if new_sharing is not None:
                    memberships = exclude_archived_memberships(
                        memberships, request.specify_user
                    )
                query_ids = list(memberships.values_list('query_id', flat=True))
                if new_sharing is not None:
                    grants = SpqueryShare.objects.filter(query_id__in=query_ids)
                    conflict = move_overwrite_conflict(grants, data, parent, new_sharing)
                    if conflict is not None:
                        return conflict
                    grants.delete()
                memberships.update(sharing_folder=new_sharing, timestampmodified=timezone.now())
                Spquery.objects.filter(pk__in=query_ids).update(version=F('version') + 1)

        folder.name = name.strip()
        folder.parent = parent
        folder.icon, folder.icon_color = appearance
        folder.save(update_fields=['name', 'parent', 'icon', 'icon_color', 'timestampmodified'])
        return JsonResponse(folder_json(folder))


@require_http_methods(['GET', 'POST'])
@login_maybe_required
@never_cache
def transfer_query_folder(request: HttpRequest, id: int) -> HttpResponse:
    """Transfer a visible folder tree and its saved queries to a new owner."""
    from django.db.models import F, Q
    from specifyweb.backend.permissions.models import SpqueryShare
    from .folder_sharing import QueryFolderOwnershipPT, descendants, sharing_ancestor

    actor = request.specify_user
    collection_id = request.specify_collection.id
    check_permission_targets(None, actor.id, [QueryFolderOwnershipPT.transfer])
    check_table_permissions(request.specify_collection, request.specify_user_agent, Spquery, 'read')

    def get_folder():
        folder = get_object_or_404(
            models.QueryFolder, pk=id, section=models.QueryFolder.Section.PERSONAL,
        )
        if folder.owner_id != actor.id and id not in received_query_folders(actor.id, collection_id):
            raise Http404('Folder not found.')
        return folder

    folder = get_folder()
    if request.method == 'GET':
        folders = models.QueryFolder.objects.filter(owner_id=folder.owner_id, section=folder.section)
        audience = sharing_ancestor(folders, folder) or folder
        recipients = eligible_transfer_owners(audience, collection_id)
        return JsonResponse({
            'ownerId': folder.owner_id,
            'ownerName': folder.owner.name,
            'users': list(recipients.values('id', 'name')),
        })

    try:
        data = json.loads(request.body)
    except ValueError:
        return HttpResponseBadRequest('Request body must contain valid JSON.')
    if not isinstance(data, dict) or any(
        type(data.get(key)) is not int or data[key] < 1
        for key in ('ownerId', 'expectedOwnerId')
    ):
        return HttpResponseBadRequest('Select a new owner.')
    new_owner_id = data['ownerId']
    old_owner_id = data['expectedOwnerId']
    if folder.owner_id != old_owner_id or new_owner_id == old_owner_id:
        return HttpResponseConflict('Folder ownership changed. Reopen the folder and try again.')

    with transaction.atomic():
        locked_users = set(Specifyuser.objects.select_for_update().filter(
            pk__in=[old_owner_id, new_owner_id]
        ).order_by('pk').values_list('pk', flat=True))
        if new_owner_id not in locked_users:
            return HttpResponseBadRequest('The new owner must have access to the folder audience.')
        folder = get_folder()
        if folder.owner_id != old_owner_id:
            return HttpResponseConflict('Folder ownership changed. Reopen the folder and try again.')
        folders = list(models.QueryFolder.objects.select_for_update().filter(
            owner_id=old_owner_id, section=folder.section,
        ).order_by('pk'))
        folder = next((item for item in folders if item.id == id), None)
        if folder is None:
            return HttpResponseConflict('Folder ownership changed. Reopen the folder and try again.')
        inherited = sharing_ancestor(folders, folder)
        if not eligible_transfer_owners(inherited or folder, collection_id).filter(pk=new_owner_id).exists():
            return HttpResponseBadRequest('The new owner must have access to the folder audience.')

        folder_ids = descendants(folders, folder.id)
        memberships = models.QueryFolderMembership.objects.filter(
            owner_id=old_owner_id, section=folder.section, folder_id__in=folder_ids,
        )
        query_ids = list(Spquery.objects.select_for_update().filter(
            pk__in=memberships.values('query_id'), specifyuser_id=old_owner_id,
        ).order_by('pk').values_list('pk', flat=True))
        if memberships.exclude(query_id__in=query_ids).exists():
            return HttpResponseConflict('The folder contains queries owned by another user.')
        if actor.id != old_owner_id and filter_queries_for_user(
            Spquery.objects.filter(pk__in=query_ids), new_owner_id, collection_id,
        ).count() != len(query_ids):
            return HttpResponseForbidden('The new owner must be able to access all queries in the folder.')

        current_time = timezone.now()
        folder.parent_id = None
        if inherited is not None and inherited.id != folder.id:
            folder.sharing_group = inherited.sharing_group
            folder.sharing_scope_id = inherited.sharing_scope_id
            memberships.filter(sharing_folder=inherited).update(
                sharing_folder=folder, timestampmodified=current_time,
            )
        folder.save(update_fields=['parent', 'sharing_group', 'sharing_scope_id', 'timestampmodified'])

        # A query stops being a received query for its new owner and stops
        # belonging to the former owner's legacy sharing section.
        models.QueryFolderMembership.objects.filter(
            Q(owner_id=new_owner_id, section=models.QueryFolder.Section.SHARED)
            | Q(owner_id=old_owner_id, section=models.QueryFolder.Section.SHARING),
            query_id__in=query_ids,
        ).delete()
        SpqueryShare.objects.filter(query_id__in=query_ids, recipient_id=new_owner_id).delete()
        models.QueryArchive.objects.filter(owner_id=old_owner_id, query_id__in=query_ids).update(
            owner_id=new_owner_id, timestampmodified=current_time,
        )
        memberships.update(owner_id=new_owner_id, timestampmodified=current_time)
        models.QueryFolder.objects.filter(pk__in=folder_ids).update(
            owner_id=new_owner_id, timestampmodified=current_time,
        )
        Spquery.objects.filter(pk__in=query_ids).update(
            specifyuser_id=new_owner_id, version=F('version') + 1, timestampmodified=current_time,
        )
    return JsonResponse({'ownerId': new_owner_id})


def eligible_transfer_owners(folder, collection_id):
    from specifyweb.backend.permissions.models import UserPolicy
    from .sharing import eligible_recipient_ids, users_with_collection_access

    ids = eligible_recipient_ids(collection_id)
    scope_fields = {
        'collection': 'pk',
        'discipline': 'discipline_id',
        'division': 'discipline__division_id',
    }
    scope_field = scope_fields.get(folder.sharing_group)
    if scope_field is not None:
        scope_collection_ids = list(
            Collection.objects.filter(**{scope_field: folder.sharing_scope_id})
            .values_list('pk', flat=True)
        )
        ids &= users_with_collection_access(scope_collection_ids)

    owners = Specifyuser.objects.filter(pk__in=ids)
    if folder.sharing_group == 'admins':
        admin_ids = UserPolicy.objects.filter(
            collection__isnull=True, resource='%', action='%',
        ).values('specifyuser_id')
        owners = owners.filter(pk__in=admin_ids)
    return owners.exclude(pk=folder.owner_id).order_by('name', 'pk')


def matches_move_sharing(data, key, folder):
    if key not in data:
        return False
    expected = data[key]
    if folder is None:
        return expected is None
    return (
        isinstance(expected, dict)
        and type(expected.get('id')) is int
        and expected['id'] == folder.id
        and expected.get('group') == folder.sharing_group
        and type(expected.get('scopeId')) is type(folder.sharing_scope_id)
        and expected.get('scopeId') == folder.sharing_scope_id
    )


@require_POST
@login_maybe_required
@never_cache
def move_query_to_folder(request: HttpRequest, id: int) -> HttpResponse:
    """Organize a visible query, updating inherited folder sharing as needed."""
    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
    try:
        data = json.loads(request.body)
    except ValueError:
        return HttpResponseBadRequest('Request body must contain valid JSON.')
    if not isinstance(data, dict):
        return HttpResponseBadRequest('Request body must be a JSON object.')
    folder_id = data.get('folderId')
    from django.db.models import F

    section = data.get('section')
    if 'folderId' in data and folder_id is None:
        if section not in (models.QueryFolder.Section.PERSONAL, models.QueryFolder.Section.SHARED):
            return HttpResponseBadRequest('Invalid query section.')
        with transaction.atomic():
            Specifyuser.objects.select_for_update().get(pk=request.specify_user.id)
            locked_query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
            ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
            is_owner = locked_query.specifyuser_id == request.specify_user.id
            if not is_owner:
                return HttpResponseForbidden('Only the query owner can move this query.')
            if section != models.QueryFolder.Section.PERSONAL:
                return HttpResponseBadRequest('The query does not belong to this query section.')
            memberships = models.QueryFolderMembership.objects.filter(
                owner=request.specify_user, query_id=id, section=section
            )
            membership = memberships.select_related('sharing_folder').first()
            source = membership.sharing_folder if membership else None
            if not matches_move_sharing(data, 'sourceSharing', source):
                response = HttpResponseConflict('Review the current source sharing.')
                response['X-Source-Sharing-Id'] = json.dumps(source.id if source else None)
                return response
            if source is not None:
                Spquery.objects.filter(pk=id).update(version=F('version') + 1)
            memberships.delete()
        return JsonResponse({'queryId': id, 'folderId': None, 'section': section})

    if type(folder_id) is not int or folder_id < 1:
        return HttpResponseBadRequest('folderId must be a positive integer.')
    folder = models.QueryFolder.objects.filter(
        pk=folder_id, owner=request.specify_user
    ).first()
    if folder is None:
        return HttpResponseBadRequest(
            'folderId must reference a folder belonging to the current user.'
        )
    from .folder_sharing import can_share_folder, sharing_ancestor

    with transaction.atomic():
        Specifyuser.objects.select_for_update().get(pk=request.specify_user.id)
        locked_query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
        is_owner = locked_query.specifyuser_id == request.specify_user.id
        if not is_owner:
            return HttpResponseForbidden('Only the query owner can move this query.')
        if folder.section == models.QueryFolder.Section.SHARED:
            return HttpResponseBadRequest('The query does not belong to this query section.')
        membership = models.QueryFolderMembership.objects.filter(
            owner=request.specify_user, query_id=id, section=folder.section
        ).first()
        previous_sharing = membership.sharing_folder_id if membership else None
        folders = list(models.QueryFolder.objects.filter(
            owner=request.specify_user, section=folder.section
        ))
        current_folder = next((item for item in folders if item.id == folder.id), None)
        if current_folder is None:
            return HttpResponseBadRequest('The destination folder no longer exists.')
        shared_folder = sharing_ancestor(folders, current_folder)
        removed_grants = False
        if folder.section == models.QueryFolder.Section.PERSONAL:
            new_sharing = shared_folder.id if shared_folder else None
            source = next((item for item in folders if item.id == previous_sharing), None)
            if (not matches_move_sharing(data, 'sourceSharing', source)
                    or not matches_move_sharing(data, 'destinationSharing', shared_folder)):
                response = HttpResponseConflict('Review the current source and destination sharing.')
                response['X-Source-Sharing-Id'] = json.dumps(previous_sharing)
                return response
            if previous_sharing != new_sharing and shared_folder is not None and not can_share_folder(
                request.specify_user.id, shared_folder.sharing_group, shared_folder.sharing_scope_id
            ):
                return HttpResponseForbidden('You cannot share query folders with this audience.')
            if shared_folder is not None:
                if models.QueryArchive.objects.filter(
                    owner=request.specify_user, query=locked_query
                ).exists():
                    return HttpResponseBadRequest('Restore this query before sharing it.')
                grants = locked_query.share_grants.all()
                conflict = move_overwrite_conflict(
                    grants, data, current_folder, shared_folder, single_query=True
                )
                if conflict is not None:
                    return conflict
                removed_grants = grants.delete()[0] > 0
        elif folder.section == models.QueryFolder.Section.SHARING and not query_is_shared(id):
            return HttpResponseBadRequest('The query does not belong to this query section.')
        models.QueryFolderMembership.objects.update_or_create(
            owner=request.specify_user,
            query_id=id,
            section=folder.section,
            defaults={'folder': folder, 'sharing_folder': shared_folder},
        )
        if removed_grants or previous_sharing != (shared_folder.id if shared_folder else None):
            Spquery.objects.filter(pk=locked_query.pk).update(version=F('version') + 1)
    return JsonResponse({'queryId': id, 'folderId': folder.id, 'section': folder.section})


@require_GET
@login_maybe_required
@never_cache
def shared_owned_queries(request: HttpRequest) -> JsonResponse:
    """Return owned query IDs shared individually or through a folder."""
    from django.db.models import Q

    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    grants, groups = shared_query_ids()
    query_ids = Spquery.objects.filter(specifyuser=request.specify_user).filter(
        Q(pk__in=grants) | Q(pk__in=groups)
    ).order_by('pk').values_list('pk', flat=True)
    return JsonResponse({'queryIds': list(query_ids)})


@require_GET
@login_maybe_required
@never_cache
def query_favorites(request: HttpRequest) -> JsonResponse:
    """Return the current user's favorites that they can still access."""
    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    visible_queries = filter_queries_for_user(
        Spquery.objects.all(), request.specify_user.id, request.specify_collection.id
    )
    query_ids = models.QueryFavorite.objects.filter(
        owner=request.specify_user, query__in=visible_queries
    ).order_by('query_id').values_list('query_id', flat=True)
    return JsonResponse({'queryIds': list(query_ids)})


@require_POST
@login_maybe_required
@never_cache
def favorite_query(request: HttpRequest, id: int) -> JsonResponse | HttpResponseBadRequest:
    """Add a visible query to personal favorites without modifying the query."""
    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
    with transaction.atomic():
        query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
        ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
        if models.QueryArchive.objects.filter(
            owner=request.specify_user, query=query
        ).exists():
            return HttpResponseBadRequest('Archived queries cannot be favorited.')
        models.QueryFavorite.objects.get_or_create(
            owner=request.specify_user, query=query
        )
    return JsonResponse({'queryId': id})


@require_POST
@login_maybe_required
@never_cache
def unfavorite_query(request: HttpRequest, id: int) -> JsonResponse:
    """Remove only the current user's favorite, leaving the query unchanged."""
    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
    with transaction.atomic():
        query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
        models.QueryFavorite.objects.filter(
            owner=request.specify_user, query=query
        ).delete()
    return JsonResponse({'queryId': id})


@require_POST
@login_maybe_required
@never_cache
def archive_query(request: HttpRequest, id: int) -> JsonResponse | HttpResponseBadRequest:
    """Archive an unshared owned query and remove its personal favorite status."""
    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
    with transaction.atomic():
        query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
        ensure_query_write_access(query, request.specify_user.id)
        if query_is_shared(query.id):
            return HttpResponseBadRequest('Only queries in Your Queries can be archived.')
        models.QueryArchive.objects.get_or_create(
            owner=request.specify_user, query=query
        )
        models.QueryFavorite.objects.filter(
            owner=request.specify_user, query=query
        ).delete()
    return JsonResponse({'queryId': id})


@require_POST
@login_maybe_required
@never_cache
def restore_query(request: HttpRequest, id: int) -> JsonResponse | HttpResponseBadRequest:
    """Restore an archived personal query to the main Your Queries list."""
    check_table_permissions(
        request.specify_collection, request.specify_user_agent, Spquery, 'read'
    )
    ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
    with transaction.atomic():
        query = get_object_or_404(Spquery.objects.select_for_update(), pk=id)
        ensure_query_write_access(query, request.specify_user.id)
        archived = models.QueryArchive.objects.filter(
            owner=request.specify_user, query=query
        )
        if not archived.exists():
            return HttpResponseBadRequest('Only archived queries can be restored.')
        if query_is_shared(query.id):
            return HttpResponseBadRequest('Stop sharing this query before restoring it to Your Queries.')
        models.QueryFolderMembership.objects.filter(
            owner=request.specify_user, query=query,
            section=models.QueryFolder.Section.PERSONAL,
        ).delete()
        archived.delete()
    return JsonResponse({'queryId': id})


def value_from_request(field, get):
    try:
        return get['f%s' % field.spQueryFieldId]
    except KeyError:
        return None

"""Determines how the date part of Query Export file names should be formatted
View the Python documentation for a comprehensive list of Format Codes:
    https://docs.python.org/3/library/datetime.html#strftime-and-strptime-format-codes

The frontend manually downloads the file when query rows are selected
Preferably, this format should remain consistent with the front-end export name


Current Format Example: 
    Wed Jun 07 2023
"""
QUERY_EXPORT_DATE_FORMAT = r"%a %b %d %Y"

def format_export_file_name(spquery, file_extension = ''):
    """Prepares and returns a file name for a given <query_name>
    
    Returns the date in the following fomrat: '<query_name> - {date_as_formatted_string}'
        Example: New Query - Wed Jun 07 2023 
    If a <file_extension> is given, concatenate the extension to the string with a '.'
    """
    query_name = spquery['name']
    is_new = 'id' not in spquery.keys()
    query_base_table = spquery['contextname']

    date_as_string = datetime.now().strftime(QUERY_EXPORT_DATE_FORMAT)
    non_extension = f"{query_name}{' ' if is_new else ''}{query_base_table if is_new else ''} - {date_as_string}"
    return non_extension if not file_extension else non_extension + ".%s" % file_extension
  

def ephemeral_statistics_to_str(spquery):
    """Return a cache key based only on inputs that affect ephemeral query results."""
    execution_fields = (
        "stringid",
        "isrelfld",
        "operstart",
        "startvalue",
        "isnot",
        "isdisplay",
        "sorttype",
        "formatname",
        "isstrict",
    )
    fields = [
        {name: field.get(name) for name in execution_fields}
        for field in sorted(spquery["fields"], key=lambda field: field["position"])
    ]
    if spquery["countonly"]:
        # Include all execution inputs to break ties between repeated string IDs.
        fields.sort(key=lambda field: (field["stringid"], json.dumps(field, sort_keys=True)))
    query = {
        "contexttableid": spquery["contexttableid"],
        "selectdistinct": spquery["selectdistinct"],
        "countonly": spquery["countonly"],
        "limit": spquery.get("limit", 20),
        "offset": spquery.get("offset", 0),
        "recordsetid": spquery.get("recordsetid"),
        "selection": parse_selection(spquery.get("selection")),
        "smushed": spquery.get("smushed"),
        "searchsynonymy": bool(spquery.get("searchsynonymy", False)),
        "formatauditrecids": spquery.get("formatauditrecids", False),
        "fields": fields,
    }
    return json.dumps(query, sort_keys=True)


@require_GET
@login_maybe_required
@never_cache
def query(request, id):
    """Executes and returns the results of query with id <id>.
    'limit' and 'offset' may be provided as GET parameters.
    """
    ensure_query_access(id, request.specify_user.id, request.specify_collection.id)
    check_permission_targets(request.specify_collection.id, request.specify_user.id, [QueryBuilderPt.execute])
    limit = int(request.GET.get('limit', 20))
    offset = int(request.GET.get('offset', 0))

    with models.session_context() as session:
        sp_query = session.query(models.SpQuery).get(int(id))
        distinct = sp_query.selectDistinct
        series = sp_query.smushed
        search_synonymy = sp_query.searchSynonymy
        tableid = sp_query.contextTableId
        count_only = sp_query.countOnly

        query_fields = [QueryField.from_spqueryfield(field, value_from_request(field, request.GET))
                       for field in sorted(sp_query.fields, key=lambda field: field.position)]

        data = execute(
            session=session, 
            collection=request.specify_collection, 
            user=request.specify_user,
            tableid=tableid, 
            distinct=distinct, 
            series=series,
            search_synonymy=search_synonymy,
            count_only=count_only, 
            query_fields=query_fields,
            limit=limit, 
            offset=offset
        )

    return HttpResponse(toJson(data), content_type='application/json')

def run_statistic_query(collection, user, spquery) -> HttpResponse:
    query_fields = fields_from_json(spquery["fields"])
    tables = get_query_tables(query_fields)
    tables.add(datamodel.get_table_by_id_strict(spquery["contexttableid"]))
    # Cached results cannot recheck query grants; formatters may follow extra paths.
    needs_live_visibility = any(
        table.name.lower() in {"spquery", "spqueryfield"} for table in tables
    ) or any(
        field.fieldspec.needs_formatted() for field in query_fields
    )

    def calculate_statistics() -> str:
        data = run_ephemeral_query(collection, user, spquery)
        return json.dumps({
            "content": toJson(data),
            "tables": sorted(table.name for table in tables),
        })

    try:
        if needs_live_visibility:
            with run_statistics_query(calculate_statistics) as content:
                pass
        else:
            # Keep metadata-bearing entries separate from older body-only cache entries.
            query_key = ephemeral_statistics_to_str(spquery)
            cache_is_current = None
            if any(
                table.name.lower() in {"spappresource", "spappresourcedata"}
                for table in tables
            ):
                def publishing_classification():
                    resource_ids = sorted(publishing_resource_ids())
                    data_ids = sorted(
                        Spappresourcedata.objects.filter(
                            spappresource_id__in=resource_ids
                        ).values_list("pk", flat=True)
                    )
                    return user.is_admin(), resource_ids, data_ids

                classification = publishing_classification()
                query_key = json.dumps([query_key, classification])
                cache_is_current = lambda: publishing_classification() == classification
            content = statistics_result(
                collection,
                user,
                query_key,
                calculate_statistics,
                cache_is_current=cache_is_current,
            )
    except StatisticsBusy:
        return busy_response()
    result = json.loads(content)
    for table_name in result["tables"]:
        check_table_permissions(
            collection, user, datamodel.get_table_strict(table_name), "read"
        )
    return HttpResponse(result["content"], content_type='application/json')

@require_POST
@login_maybe_required
@never_cache
def ephemeral(request):
    """Execute the query provided as JSON in the POST body."""

    spquery, collection = get_query(request)
    if request.headers.get("Specify-Statistic") == "true":
        return run_statistic_query(collection, request.specify_user, spquery)

    data = run_ephemeral_query(collection, request.specify_user, spquery)

    return HttpResponse(toJson(data), content_type='application/json')

def get_query(request):
    try:
        spquery = json.load(request)
    except ValueError as e:
        return HttpResponseBadRequest(e)

    if 'collectionid' in spquery:
        collection = Collection.objects.get(pk=spquery['collectionid'])
        logger.debug('forcing collection to %s', collection.collectionname)
    else:
        collection = request.specify_collection
    
    check_permission_targets(collection.id, request.specify_user.id, [QueryBuilderPt.execute])
    parse_selection(spquery.get("selection"))
    return spquery, collection

@require_POST
@login_maybe_required
@never_cache
def batch_edit(request):
    """Executes and returns the results of the query provided as JSON in the POST body."""
    spquery, collection = get_query(request)
    ds_id, ds_name = run_batch_edit(collection, request.specify_user, spquery, request.specify_user_agent)
    return HttpResponse(toJson({"id": ds_id, "name": ds_name}), status=201, content_type='application/json')

@require_POST
@login_maybe_required
@never_cache
def export_csv(request):
    """Executes and return as CSV the results of the query provided as JSON in the POST body."""
    try:
        spquery = json.load(request)
    except ValueError as e:
        return HttpResponseBadRequest(e)

    parse_selection(spquery.get("selection"))
    logger.info('export query: %s', spquery)

    if 'collectionid' in spquery:
        collection = Collection.objects.get(pk=spquery['collectionid'])
        logger.debug('forcing collection to %s', collection.collectionname)
    else:
        collection = request.specify_collection

    check_permission_targets(collection.id, request.specify_user.id, [
        QueryBuilderPt.execute, QueryBuilderPt.export_csv])
    
    file_name = format_export_file_name(spquery, "csv")

    thread = Thread(target=do_export, args=(spquery, collection, request.specify_user, file_name, 'csv', None))
    thread.daemon = True
    thread.start()
    return HttpResponse('OK', content_type='text/plain')

@require_POST
@login_maybe_required
@never_cache
def export_kml(request):
    """Executes and return as KML the results of the query provided as JSON in the POST body."""
    try:
        spquery = json.load(request)
    except ValueError as e:
        return HttpResponseBadRequest(e)

    parse_selection(spquery.get("selection"))
    logger.info('export query: %s', spquery)

    abs_uri = request.build_absolute_uri('')
    the_host = abs_uri.replace(request.path_info,'')

    if 'collectionid' in spquery:
        collection = Collection.objects.get(pk=spquery['collectionid'])
        logger.debug('forcing collection to %s', collection.collectionname)
    else:
        collection = request.specify_collection

    check_permission_targets(collection.id, request.specify_user.id, [
        QueryBuilderPt.execute, QueryBuilderPt.export_kml])

    file_name = format_export_file_name(spquery, "kml")

    thread = Thread(target=do_export, args=(spquery, collection, request.specify_user, file_name, 'kml', the_host))
    thread.daemon = True
    thread.start()
    return HttpResponse('OK', content_type='text/plain')


@require_POST
@login_maybe_required
@never_cache
def export_to_web_portal(request):
    """Executes and returns as ZIP the web portal export package for the query provided as JSON in the POST body."""
    try:
        spquery = json.load(request)
    except ValueError:
        return HttpResponseBadRequest('Invalid query data.')

    try:
        parse_selection(spquery.get("selection"))
    except BadRequest:
        logger.warning("Invalid selection data provided for web portal export.", exc_info=True)
        return HttpResponseBadRequest('Invalid selection data.')
    spquery_log_preview = str(spquery)[:200] if isinstance(spquery, dict) else spquery
    spquery_log_preview = str(spquery_log_preview).replace('\r', '').replace('\n', '')
    logger.info('export web portal query: %s', spquery_log_preview)

    if 'collectionid' in spquery:
        collection = Collection.objects.get(pk=spquery['collectionid'])
        logger.debug('forcing collection to %s', collection.collectionname)
    else:
        collection = request.specify_collection

    check_permission_targets(collection.id, request.specify_user.id, [
        QueryBuilderPt.execute,
        QueryBuilderPt.export_to_web_portal,
    ])

    file_name = format_export_file_name(spquery, 'zip')

    thread = Thread(
        target=do_export,
        args=(spquery, collection, request.specify_user, file_name, 'webportal', None),
    )
    thread.daemon = True
    thread.start()
    return HttpResponse('OK', content_type='text/plain')

@require_POST
@login_maybe_required
@never_cache
def make_recordset(request): # pragma: no cover
    """Executes the query provided as JSON in the POST body and creates a
    recordset of the result. Redirects to the URL of the created recordset.
    """
    check_permission_targets(request.specify_collection.id, request.specify_user.id, [QueryBuilderPt.execute])
    check_permission_targets(request.specify_collection.id, request.specify_user.id, [QueryBuilderPt.create_recordset])
    check_table_permissions(request.specify_collection, request.specify_user, Recordset, "create")
    try:
        recordset_info = json.load(request)
    except ValueError as e:
        return HttpResponseBadRequest(e)

    spquery = recordset_info["fromquery"]
    parse_selection(spquery.get("selection"))
    collection = (
        Collection.objects.get(pk=spquery["collectionid"])
        if spquery.get("collectionid") is not None
        else request.specify_collection
    )
    check_permission_targets(collection.id, request.specify_user.id, [
        QueryBuilderPt.execute, QueryBuilderPt.create_recordset,
    ])
    check_table_permissions(collection, request.specify_user, Recordset, "create")
    new_rs_id = recordset(collection, request.specify_user,
                          request.specify_user_agent, recordset_info)

    return HttpResponseRedirect(uri_for_model('recordset', new_rs_id))

@login_maybe_required
@require_POST
def merge_recordsets(request: HttpRequest) -> JsonResponse:
    # Why does this require execute permission?
    check_permission_targets(request.specify_collection.id, request.specify_user.id, [QueryBuilderPt.execute])
    check_permission_targets(request.specify_collection.id, request.specify_user.id, [QueryBuilderPt.create_recordset])
    check_table_permissions(request.specify_collection, request.specify_user, Recordset, "create")
    
    try:
        # The request body should be a JSON object with a 'recordsetids' key, that has a list of recordset IDs to merge
        request_data = json.loads(request.body)
        recordset_ids = request_data.get('recordsetids', [])

        if not recordset_ids:
            return JsonResponse({'error': 'No recordset IDs provided'}, status=400)

        # Get the recordset records for the given IDs from the RecordSet table
        recordsets = Recordset.objects.filter(id__in=recordset_ids)

        if not recordsets.exists():
            # This should be HTTP error (rather than being a JSON response)
            return JsonResponse({'error': 'No valid recordsets found'}, status=404)
        
        first_recordset_name = recordsets.first().name

        # Verify that the 'tableid' field in all the recordsets is the same
        tableid = recordsets.first().dbtableid
        if not all(recordset.dbtableid == tableid for recordset in recordsets):
            return JsonResponse({'error': 'All recordsets must have the same tableid'}, status=400)

        model_name = model_names_by_table_id[tableid] if tableid in model_names_by_table_id else None
        current_date = timezone.now().strftime('%Y-%m-%d')
        if not model_name: # this check is unnecessary.
            return JsonResponse({'error': 'Model not found for tableid'}, status=400)

        # Get all the recordsetitems for the given recordsets
        recordsetitems = Recordsetitem.objects.filter(recordset__in=recordsets)

        # Get a list of record IDs from the recordsetitems
        records_ids = recordsetitems.values_list('recordid', flat=True).distinct()

        with transaction.atomic():
            # Create a new recordsset record
            new_recordset = Recordset.objects.create(
                dbtableid=tableid,
                name=first_recordset_name,
                type=0,
                collectionmemberid=request.specify_collection.id,
                specifyuser=request.specify_user,
                createdbyagent=request.specify_user_agent,
                modifiedbyagent=request.specify_user_agent,
            )

            # Create a new recordsetitem record for each record ID in the list
            Recordsetitem.objects.bulk_create([
                Recordsetitem(
                    recordset=new_recordset,
                    recordid=record_id,
                ) for record_id in records_ids
            ])

            # Delete the old recordsetitem and recordset records
            recordsetitems.delete()
            recordsets.delete()

        # FEAT: Make it return the new recordset id.
        return JsonResponse({'message': 'Recordset merge successful'}, status=200)

    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON'}, status=400)
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=500)

@require_POST
@login_maybe_required
@never_cache
def return_loan_preps(request):
    check_permission_targets(request.specify_collection.id, request.specify_user.id, [QueryBuilderPt.execute])
    check_table_permissions(request.specify_collection, request.specify_user, Loanreturnpreparation, "create")
    check_table_permissions(request.specify_collection, request.specify_user, Loanpreparation, "read")
    check_table_permissions(request.specify_collection, request.specify_user, Loan, "update")
    try:
        data = json.load(request)
    except ValueError as e:
        return HttpResponseBadRequest(e)

    to_return = rlp(request.specify_collection, request.specify_user, request.specify_user_agent, data)

    resp = defaultdict(lambda: {'loanpreparations': list()})
    for lp_id, quantity, loan_id, loan_no in to_return:
        item = resp[loan_id]
        item['loannumber'] = loan_no
        item['loanpreparations'].append({'loanpreparationid': lp_id, 'quantity': int(quantity)})

    return JsonResponse(resp, safe=False)
