import hashlib
import json

from django.db import transaction
from django.db.models import F
from django.http import HttpResponseBadRequest, HttpResponseForbidden, JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from specifyweb.backend.context.collection_access import users_collections_for_sp7
from specifyweb.backend.permissions.models import SpqueryShare
from specifyweb.backend.permissions.permissions import (
    CollectionAccessPT, PermissionTarget, PermissionTargetAction, query_pt,
)
from specifyweb.specify.models import (
    Collection, Discipline, Division, Specifyuser, Spquery,
)
from specifyweb.specify.views import HttpResponseConflict, login_maybe_required

from .models import QueryArchive, QueryFolder, QueryFolderMembership

SCOPED_SHARING_GROUPS = {
    'division': (Division, 'name'),
    'discipline': (Discipline, 'name'),
    'collection': (Collection, 'collectionname'),
}


class QueryFolderSharingPT(PermissionTarget):
    resource = "/querybuilder/folder"
    share_collection = PermissionTargetAction()


class QueryWideFolderSharingPT(PermissionTarget):
    resource = "/querybuilder/folder_audience"
    share_discipline = PermissionTargetAction()
    share_division = PermissionTargetAction()
    share_institution = PermissionTargetAction()


class QueryFolderOwnershipPT(PermissionTarget):
    resource = "/querybuilder/folder_ownership"
    transfer = PermissionTargetAction()


INSTITUTION_SHARING_ACTIONS = {
    'everyone': QueryWideFolderSharingPT.share_institution,
    'admins': QueryWideFolderSharingPT.share_institution,
    'division': QueryWideFolderSharingPT.share_division,
    'discipline': QueryWideFolderSharingPT.share_discipline,
}


def can_share_folder(user_id, group, scope_id):
    if group == 'collection':
        return (
            query_pt(scope_id, user_id, CollectionAccessPT.access).allowed
            and query_pt(scope_id, user_id, QueryFolderSharingPT.share_collection).allowed
        )
    return query_pt(None, user_id, INSTITUTION_SHARING_ACTIONS[group]).allowed


def folder_sharing_permissions(user_id):
    groups = [
        group for group in INSTITUTION_SHARING_ACTIONS
        if can_share_folder(user_id, group, None)
    ]
    scopes = {
        'collection': [
            {'id': collection.id, 'name': collection.collectionname or ''}
            for collection in users_collections_for_sp7(user_id)
            if can_share_folder(user_id, 'collection', collection.id)
        ],
    }
    for group in ('discipline', 'division'):
        model, field = SCOPED_SHARING_GROUPS[group]
        scopes[group] = [
            {'id': scope_id, 'name': name or ''}
            for scope_id, name in model.objects.order_by(field, 'id').values_list('id', field)
        ] if group in groups else []
    return {'groups': groups, 'scopes': scopes}


def sharing_scope_names(folders):
    """Resolve display names of division/discipline/collection sharing scopes."""
    names = {}
    for group, (model, name_field) in SCOPED_SHARING_GROUPS.items():
        scope_ids = {
            folder.sharing_scope_id for folder in folders
            if folder.sharing_group == group and folder.sharing_scope_id is not None
        }
        if scope_ids:
            names.update({
                (group, scope_id): name
                for scope_id, name in model.objects.filter(
                    pk__in=scope_ids
                ).values_list('pk', name_field)
            })
    return names


def descendants(folders, folder_id):
    children_by_parent = {}
    for folder in folders:
        children_by_parent.setdefault(folder.parent_id, []).append(folder.id)

    result = {folder_id}
    pending = [folder_id]
    while pending:
        parent_id = pending.pop()
        for child_id in children_by_parent.get(parent_id, ()):
            if child_id not in result:
                result.add(child_id)
                pending.append(child_id)
    return result


def sharing_ancestor(folders, folder):
    by_id = {item.id: item for item in folders}
    while folder is not None:
        if folder.sharing_group is not None:
            return folder
        folder = by_id.get(folder.parent_id)
    return None


def exclude_archived_memberships(memberships, owner):
    return memberships.exclude(
        query_id__in=QueryArchive.objects.filter(owner=owner).values('query_id')
    )


def overwrite_revision(folder_id, grants):
    recipients = list(grants.order_by('query_id', 'recipient_id', 'collection_id').values_list(
        'query_id', 'recipient_id', 'collection_id'
    ))
    if not recipients:
        return None
    return hashlib.sha256(json.dumps((folder_id, recipients)).encode()).hexdigest()


@require_http_methods(['GET', 'PUT', 'DELETE'])
@login_maybe_required
@never_cache
def manage_folder_sharing(request, id):
    with transaction.atomic():
        Specifyuser.objects.select_for_update().get(pk=request.specify_user.id)
        folders = list(QueryFolder.objects.filter(
            owner=request.specify_user, section=QueryFolder.Section.PERSONAL
        ))
        folder = get_object_or_404(
            QueryFolder, pk=id, owner=request.specify_user,
            section=QueryFolder.Section.PERSONAL,
        )
        folder_ids = descendants(folders, folder.id)
        memberships = QueryFolderMembership.objects.filter(
            owner=request.specify_user, section=QueryFolder.Section.PERSONAL,
            folder_id__in=folder_ids, query__specifyuser=request.specify_user,
        )
        if request.method == 'GET':
            active_memberships = exclude_archived_memberships(memberships, request.specify_user)
            grants = SpqueryShare.objects.filter(query_id__in=active_memberships.values('query_id'))
            revision = overwrite_revision(folder.id, grants)
            return JsonResponse({
                'sharingGroup': folder.sharing_group,
                'sharingScopeId': folder.sharing_scope_id,
                'sharingScopeName': sharing_scope_names([folder]).get(
                    (folder.sharing_group, folder.sharing_scope_id)
                ),
                'hasSharedQueries': revision is not None,
                'overwriteRevision': revision,
            })

        # The owner lock serializes validation and writes across sharing requests.
        try:
            data = json.loads(request.body)
        except ValueError:
            return HttpResponseBadRequest('Request body must contain valid JSON.')
        if not isinstance(data, dict) or 'expectedSharingGroup' not in data:
            return HttpResponseBadRequest('expectedSharingGroup is required.')
        if (data['expectedSharingGroup'], data.get('expectedSharingScopeId')) != (
            folder.sharing_group, folder.sharing_scope_id
        ):
            return HttpResponseConflict('Folder sharing has changed. Reload its settings and try again.')

        if request.method == 'DELETE':
            if folder.sharing_group is None:
                return HttpResponseBadRequest('This folder is not shared.')
            queries = list(Spquery.objects.filter(
                pk__in=memberships.values('query_id')
            ).order_by('pk').select_for_update())
            memberships.filter(sharing_folder=folder).update(
                sharing_folder=None, timestampmodified=timezone.now()
            )
            folder.sharing_group = None
            folder.sharing_scope_id = None
            folder.save(update_fields=['sharing_group', 'sharing_scope_id', 'timestampmodified'])
            Spquery.objects.filter(pk__in=[query.pk for query in queries]).update(
                version=F('version') + 1
            )
            return JsonResponse({'sharingGroup': None})

        if data.get('sharingGroup') not in (
            'everyone', 'admins', *SCOPED_SHARING_GROUPS
        ):
            return HttpResponseBadRequest(
                'sharingGroup must be everyone, admins, division, discipline, or collection.'
            )
        group = data['sharingGroup']
        scope_id = None
        if group in SCOPED_SHARING_GROUPS:
            scope_id = data.get('sharingScopeId')
            scope_model, _ = SCOPED_SHARING_GROUPS[group]
            if type(scope_id) is not int or not scope_model.objects.filter(
                pk=scope_id
            ).exists():
                return HttpResponseBadRequest(
                    'sharingScopeId must reference an existing scope.'
                )
        if not can_share_folder(request.specify_user.id, group, scope_id):
            return HttpResponseForbidden('You cannot share query folders with this audience.')
        parent = next((item for item in folders if item.id == folder.parent_id), None)
        if sharing_ancestor(folders, parent) is not None:
            return HttpResponseConflict('This folder is already shared through a folder above it.')
        if any(
            item.id != folder.id and item.id in folder_ids and item.sharing_group is not None
            for item in folders
        ):
            return HttpResponseConflict('This folder cannot be shared while one of its subfolders is shared.')
        # Lock first so an archive cannot race the sharing decision.
        list(Spquery.objects.filter(
            pk__in=memberships.values('query_id')
        ).order_by('pk').select_for_update())
        memberships = exclude_archived_memberships(memberships, request.specify_user)
        query_ids = list(memberships.values_list('query_id', flat=True))
        grants = SpqueryShare.objects.filter(query_id__in=query_ids)
        revision = overwrite_revision(folder.id, grants)
        if data.get('overwriteRevision') != revision or (
            revision is not None and data.get('overwrite') is not True
        ):
            return HttpResponseConflict('Review the current query sharing before overwriting it.')
        grants.delete()
        folder.sharing_group = group
        folder.sharing_scope_id = scope_id
        folder.save(update_fields=['sharing_group', 'sharing_scope_id', 'timestampmodified'])
        memberships.update(sharing_folder=folder, timestampmodified=timezone.now())
        Spquery.objects.filter(pk__in=query_ids).update(
            version=F('version') + 1
        )
        return JsonResponse({
            'sharingGroup': folder.sharing_group,
            'sharingScopeId': folder.sharing_scope_id,
        })
