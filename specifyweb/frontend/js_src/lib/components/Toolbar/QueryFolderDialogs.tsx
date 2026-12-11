import React from 'react';

import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { ajax } from '../../utils/ajax';
import { colorChoices } from '../../utils/colors';
import type { RA } from '../../utils/types';
import { camelToHuman } from '../../utils/utils';
import { Button } from '../Atoms/Button';
import { critterIcons } from '../Atoms/CritterIcons';
import { Input, Label, Select } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { tables } from '../DataModel/tables';
import { userInformation } from '../InitialContext/userInformation';
import { loadingGif } from '../Molecules';
import { Dialog } from '../Molecules/Dialog';
import { QueryFolderIcon } from './QueryFolderIcon';
import {
  canShareFolderWith,
  folderSharing,
  sharingAncestor,
  sharingTitle,
} from './QueryFolderTree';
import type {
  FolderSharingPermissions,
  QueryFolder,
  QueryFolderOption,
  QuerySharingGroup,
  SharingScopeOption,
} from './QueryFolderTree';

type FolderIconOption = {
  readonly id: string | undefined;
  readonly name: string;
};

export function ShareQueryFolderDialog({
  sharingPermissions,
  folder,
  pending,
  warning,
  conflict,
  onClose,
  onRevoke,
  onShare,
}: {
  readonly sharingPermissions?: FolderSharingPermissions;
  readonly folder: QueryFolder;
  readonly pending: boolean;
  readonly warning: boolean;
  readonly conflict: boolean;
  readonly onClose: () => void;
  readonly onRevoke: () => void;
  readonly onShare: (
    group: QuerySharingGroup,
    scope?: SharingScopeOption
  ) => void;
}): JSX.Element {
  const isShared = folder.sharingGroup !== undefined;
  const [reviewWarning, setReviewWarning] = React.useState(
    warning && !isShared
  );
  const [confirmRevoke, setConfirmRevoke] = React.useState(false);
  const [selection, setSelection] = React.useState<{
    readonly group: QuerySharingGroup | undefined;
    readonly scope?: SharingScopeOption;
  }>({
    group: folder.sharingGroup,
    scope:
      folder.sharingScopeId === undefined
        ? undefined
        : { id: folder.sharingScopeId, name: folder.sharingScopeName ?? '' },
  });
  const submitSharing = (): void => {
    if (selection.group !== undefined)
      onShare(selection.group, selection.scope);
  };
  const name = React.useId();
  const currentSharing = folderSharing(folder);
  const sections = [
    {
      label: tables.Collection.label,
      options: (sharingPermissions?.scopes.collection ?? []).map((scope) => ({
        group: 'collection' as const,
        scope,
        label: queryText.shareWithScope({ scopeName: scope.name }),
      })),
    },
    ...(['discipline', 'division'] as const).map((group) => ({
      label:
        group === 'discipline'
          ? tables.Discipline.label
          : tables.Division.label,
      options: (sharingPermissions?.scopes[group] ?? []).map((scope) => ({
        group,
        scope,
        label: queryText.shareWithScope({ scopeName: scope.name }),
      })),
    })),
    {
      label: tables.Institution.label,
      options: [
        {
          group: 'everyone' as const,
          scope: undefined,
          label: queryText.shareWithEveryone(),
        },
        {
          group: 'admins' as const,
          scope: undefined,
          label: queryText.shareWithAdmins(),
        },
      ].filter(({ group }) => canShareFolderWith(sharingPermissions, group)),
    },
  ].filter(({ options }) => options.length > 0);
  const canSave = canShareFolderWith(
    sharingPermissions,
    selection.group,
    selection.scope?.id
  );
  return (
    <Dialog
      className={{
        container:
          'w-[32rem] max-w-[calc(100%_-_2rem)] max-h-[90dvh] rounded-lg shadow-xl',
        content: 'flex flex-col gap-4',
        buttonContainer: 'flex-wrap items-center justify-end',
      }}
      dimensionsKey={false}
      icon={confirmRevoke || reviewWarning ? 'warning' : icons.share}
      header={
        confirmRevoke
          ? queryText.revokeQuerySharing()
          : isShared
            ? queryText.manageFolderSharing()
            : queryText.shareFolder()
      }
      onClose={(): void => {
        if (!pending) onClose();
      }}
      buttons={
        <>
          {isShared && !confirmRevoke && !reviewWarning && (
            <Button.LikeLink
              className="mr-auto text-red-700 dark:text-red-400"
              disabled={pending}
              onClick={(): void => setConfirmRevoke(true)}
            >
              {queryText.revokeQuerySharing()}
            </Button.LikeLink>
          )}
          <Button.DialogClose disabled={pending}>
            {commonText.cancel()}
          </Button.DialogClose>
          {confirmRevoke ? (
            <Button.Danger disabled={pending} onClick={onRevoke}>
              {queryText.revokeQuerySharing()}
            </Button.Danger>
          ) : reviewWarning ? (
            <Button.Warning
              disabled={pending || (isShared && !canSave)}
              onClick={(): void =>
                isShared ? submitSharing() : setReviewWarning(false)
              }
            >
              {commonText.proceed()}
            </Button.Warning>
          ) : sections.length > 0 ? (
            <Button.Success
              disabled={pending || !canSave}
              onClick={(): void => {
                if (selection.group === undefined) return;
                if (isShared && warning) setReviewWarning(true);
                else submitSharing();
              }}
            >
              {commonText.save()}
            </Button.Success>
          ) : null}
        </>
      }
    >
      <div className="flex min-w-0 items-center gap-3 rounded-md bg-gray-100 p-3 dark:bg-neutral-800">
        <span className="shrink-0">{icons.folder}</span>
        <div className="min-w-0">
          <p className="break-words font-semibold">{folder.name}</p>
          <p className="text-sm">
            {currentSharing === undefined
              ? queryText.privateQueryFolder()
              : sharingTitle(currentSharing)}
          </p>
        </div>
      </div>
      {conflict && (
        <p
          className="rounded-md bg-amber-50 p-3 dark:bg-amber-950"
          role="status"
        >
          {queryText.folderSharingConflict()}
        </p>
      )}
      {confirmRevoke ? (
        <p>{queryText.revokeFolderSharingDescription()}</p>
      ) : reviewWarning ? (
        <p
          className="rounded-md bg-amber-50 p-3 dark:bg-amber-950"
          role="alert"
        >
          {queryText.folderSharingWarning()}
        </p>
      ) : sections.length === 0 ? (
        <p>{queryText.noFolderSharingAudiences()}</p>
      ) : (
        <>
          <p className="text-sm">{queryText.folderSharingDescription()}</p>
          <fieldset className="flex min-w-0 flex-col gap-3" disabled={pending}>
            <legend className="mb-2 font-semibold">
              {queryText.folderSharingAudience()}
            </legend>
            {sections.map(({ label, options }) => (
              <div className="flex flex-col gap-1" key={label}>
                <p className="text-sm font-medium">{label}</p>
                {options.map(({ group, scope, label: optionLabel }) => {
                  const checked =
                    selection.group === group &&
                    selection.scope?.id === scope?.id;
                  return (
                    <Label.Inline
                      className={`cursor-pointer items-center gap-2 rounded-md border px-3 py-2 ${
                        checked
                          ? 'border-brand-400 bg-brand-100 dark:bg-neutral-700'
                          : 'border-gray-200 hover:bg-gray-50 dark:border-neutral-700 dark:hover:bg-neutral-800'
                      }`}
                      key={scope?.id ?? group}
                    >
                      <Input.Radio
                        name={name}
                        checked={checked}
                        onChange={(): void => setSelection({ group, scope })}
                      />
                      {optionLabel}
                    </Label.Inline>
                  );
                })}
              </div>
            ))}
          </fieldset>
        </>
      )}
    </Dialog>
  );
}

export function MoveQueryToFolderDialog({
  sharingPermissions,
  folders,
  queryName,
  pending,
  submitting = false,
  sharingConflict = false,
  overwriteRequested = false,
  isShared,
  isPersonal,
  currentFolder,
  currentSharingFolder,
  onClose,
  onMove,
  sharing,
}: {
  readonly sharingPermissions?: FolderSharingPermissions;
  readonly folders: RA<QueryFolderOption>;
  readonly queryName: string;
  readonly pending: boolean;
  readonly submitting?: boolean;
  readonly sharingConflict?: boolean;
  readonly overwriteRequested?: boolean;
  readonly isShared: boolean;
  readonly isPersonal: boolean;
  readonly currentFolder?: QueryFolder;
  readonly currentSharingFolder: QueryFolder | undefined;
  readonly onClose: () => void;
  readonly sharing?: JSX.Element;
  readonly onMove: (folderId: number | null, overwrite: boolean) => void;
}): JSX.Element {
  const individuallyShared =
    isPersonal && isShared && currentSharingFolder === undefined;
  const [view, setView] = React.useState<'folder' | 'people'>(() =>
    sharing !== undefined && individuallyShared
      ? 'people'
      : 'folder'
  );
  const canChoosePeople =
    sharing !== undefined && currentSharingFolder === undefined;
  const [folderId, setFolderId] = React.useState('');
  const [confirmSharing, setConfirmSharing] = React.useState(false);
  const allFolders = folders.map(({ folder }) => folder);
  const isUnfiled = folderId === 'unfiled';
  const sharingFolderFor = (id: number): QueryFolder | undefined =>
    sharingAncestor(allFolders, id);
  const isDestinationDisabled = (id: number): boolean => {
    const destination = sharingFolderFor(id);
    return (
      isPersonal &&
      destination !== undefined &&
      currentSharingFolder?.id !== destination.id &&
      !canShareFolderWith(
        sharingPermissions,
        destination.sharingGroup,
        destination.sharingScopeId
      )
    );
  };
  const selectedFolder = allFolders.find(
    (folder) => folder.id.toString() === folderId
  );
  const cannotMove =
    individuallyShared ||
    (isUnfiled
      ? currentFolder === undefined
      : selectedFolder === undefined ||
        selectedFolder.id === currentFolder?.id ||
        isDestinationDisabled(selectedFolder.id));
  const destination =
    selectedFolder === undefined
      ? undefined
      : sharingFolderFor(selectedFolder.id);
  const overwrite =
    isPersonal &&
    (individuallyShared || overwriteRequested) &&
    destination !== undefined;
  const sharingChanges =
    isPersonal &&
    (overwrite ||
      currentSharingFolder?.sharingGroup !== destination?.sharingGroup ||
      currentSharingFolder?.sharingScopeId !== destination?.sharingScopeId);
  React.useEffect(() => {
    setConfirmSharing(false);
  }, [
    currentSharingFolder?.id,
    currentSharingFolder?.sharingGroup,
    currentSharingFolder?.sharingScopeId,
    destination?.id,
    destination?.sharingGroup,
    destination?.sharingScopeId,
    overwrite,
  ]);
  const destinationSharing = destination && folderSharing(destination);
  const currentSharing =
    currentSharingFolder && folderSharing(currentSharingFolder);
  const audience = !isPersonal
    ? queryText.queryMoveUnchangedAudience()
    : destinationSharing !== undefined
      ? sharingTitle(destinationSharing)
      : individuallyShared
        ? queryText.queryMoveIndividualAudience()
        : queryText.queryMovePrivateAudience();
  const destinationAudience = queryText.queryMoveDestinationAudience({
    audience,
  });
  return (
    <Dialog
      header={
        sharing === undefined
          ? queryText.moveQueryToFolder({ queryName })
          : queryText.manageQueryFolderAndSharing({ queryName })
      }
      icon={view === 'people' ? icons.users : icons.folder}
      onClose={(): void => {
        if (!submitting) onClose();
      }}
      buttons={
        <>
          <Button.DialogClose disabled={submitting}>
            {commonText.cancel()}
          </Button.DialogClose>
          {view === 'people' ? null : confirmSharing ? (
            <Button.Warning
              disabled={pending || cannotMove}
              onClick={(): void =>
                onMove(isUnfiled ? null : Number(folderId), overwrite)
              }
            >
              {commonText.proceed()}
            </Button.Warning>
          ) : (
            <Button.Info
              disabled={cannotMove || pending}
              onClick={(): void => {
                if (sharingChanges) setConfirmSharing(true);
                else onMove(isUnfiled ? null : Number(folderId), false);
              }}
            >
              {isUnfiled ? queryText.removeQueryFromFolder() : queryText.moveQuery()}
            </Button.Info>
          )}
        </>
      }
    >
      {canChoosePeople && !confirmSharing && (
        <fieldset className="flex flex-wrap gap-x-4" disabled={pending}>
          <legend>{queryText.querySharingMethod()}</legend>
          {(['folder', 'people'] as const).map((method) => (
            <label className="flex items-center gap-2" key={method}>
              <input
                checked={view === method}
                disabled={method === 'folder' && individuallyShared}
                type="radio"
                onChange={(): void => setView(method)}
              />
              {method === 'folder'
                ? queryText.querySharingFolderTab()
                : queryText.querySharingPeopleTab()}
            </label>
          ))}
        </fieldset>
      )}
      {individuallyShared && <p>{queryText.removeRecipientsBeforeMoving()}</p>}
      {view === 'folder' && (
        <>
          {!pending && (
            <p>
              {queryText.queryCurrentLocation({
                location:
                  currentFolder?.name ??
                  (isPersonal
                    ? queryText.yourQueries()
                    : queryText.sharedQueries()),
              })}
            </p>
          )}
          {sharingConflict && (
            <p role="alert">{queryText.queryMoveConflict()}</p>
          )}
          {confirmSharing ? (
            <div role="alert">
              <p>{queryText.queryMoveAudienceWarning()}</p>
              <p>{destinationAudience}</p>
              {overwrite && <p>{queryText.folderSharingWarning()}</p>}
            </div>
          ) : pending && folders.length === 0 ? (
            loadingGif
          ) : folders.length === 0 && currentFolder === undefined && isPersonal ? (
            <p>{queryText.noFolders()}</p>
          ) : (
            <>
              <Label.Block>
                {queryText.folders()}
                <Select
                  value={folderId}
                  disabled={pending}
                  onValueChange={setFolderId}
                >
                  <option value="">{queryText.chooseFolder()}</option>
                  {currentFolder !== undefined && (
                    <option value="unfiled">{queryText.noFolder()}</option>
                  )}
                  {folders.map(({ folder, depth }) => (
                    <option
                      disabled={isDestinationDisabled(folder.id)}
                      key={folder.id}
                      value={folder.id}
                    >
                      {`${'-- '.repeat(depth)}${folder.name}`}
                    </option>
                  ))}
                </Select>
              </Label.Block>
              {folderId !== '' && <p>{destinationAudience}</p>}
            </>
          )}
          {currentSharing !== undefined && !confirmSharing && (
            <p>{sharingTitle(currentSharing)}</p>
          )}
        </>
      )}
      {canChoosePeople && !confirmSharing && (
        <div hidden={view !== 'people'}>{sharing}</div>
      )}
    </Dialog>
  );
}

export function CreateQueryFolderDialog({
  sharingPermissions,
  conflictCount = 0,
  overwriteConflict = false,
  folders,
  folder,
  pending,
  reloadError,
  onClose,
  onSave,
  onRetryReload,
  onTransferOwnership,
}: {
  readonly sharingPermissions?: FolderSharingPermissions;
  readonly folders: RA<QueryFolderOption>;
  readonly folder?: QueryFolder;
  readonly conflictCount?: number;
  readonly overwriteConflict?: boolean;
  readonly pending: boolean;
  readonly reloadError?: string;
  readonly onClose: () => void;
  readonly onSave: (values: QueryFolderValues) => void;
  readonly onRetryReload?: () => void;
  readonly onTransferOwnership?: () => void;
}): JSX.Element {
  const [name, setName] = React.useState(folder?.name ?? '');
  const [parentId, setParentId] = React.useState(
    folder?.parentId?.toString() ?? ''
  );
  const [icon, setIcon] = React.useState<string | undefined>(
    folder?.icon?.startsWith('svg:') ? folder.icon : undefined
  );
  const [color, setColor] = React.useState<string | undefined>(
    folder?.iconColor
  );
  const [confirmSharing, setConfirmSharing] = React.useState(false);
  const trimmedName = name.trim();
  const allFolders = folders.map(({ folder: item }) => item);
  const foldersById = new Map(allFolders.map((item) => [item.id, item]));
  const childrenByParentId = new Map<number | null, QueryFolder[]>();
  for (const item of allFolders) {
    const siblings = childrenByParentId.get(item.parentId);
    if (siblings === undefined) childrenByParentId.set(item.parentId, [item]);
    else siblings.push(item);
  }
  const byId = (id: number | null): QueryFolder | undefined =>
    id === null ? undefined : foldersById.get(id);
  const sharingAncestorId = (id: number | null): number | null => {
    let current = byId(id);
    while (current !== undefined) {
      if (current.sharingGroup !== undefined) return current.id;
      current = byId(current.parentId);
    }
    return null;
  };
  const descendantIds = new Set<number>();
  if (folder !== undefined) {
    const pending = [folder.id];
    while (pending.length > 0) {
      const id = pending.pop();
      if (id === undefined || descendantIds.has(id)) continue;
      descendantIds.add(id);
      for (const child of childrenByParentId.get(id) ?? [])
        pending.push(child.id);
    }
  }
  const isDescendant = (candidate: QueryFolder): boolean => {
    return descendantIds.has(candidate.id);
  };
  const previousSharingId =
    folder?.section === 'personal' ? sharingAncestorId(folder.parentId) : null;
  const isDestinationDisabled = (id: number | null): boolean => {
    const destination = byId(sharingAncestorId(id));
    return (
      folder?.section === 'personal' &&
      destination !== undefined &&
      previousSharingId !== destination.id &&
      !canShareFolderWith(
        sharingPermissions,
        destination.sharingGroup,
        destination.sharingScopeId
      )
    );
  };
  const selectedParentId = parentId === '' ? null : Number(parentId);
  const newSharingId =
    folder?.section === 'personal' ? sharingAncestorId(selectedParentId) : null;
  const sharingChanges = previousSharingId !== newSharingId;
  const previousFolder = byId(previousSharingId);
  const newFolder = byId(newSharingId);
  React.useEffect(() => {
    setConfirmSharing(false);
  }, [
    conflictCount,
    previousSharingId,
    previousFolder?.sharingGroup,
    previousFolder?.sharingScopeId,
    newSharingId,
    newFolder?.sharingGroup,
    newFolder?.sharingScopeId,
  ]);
  const describeSharing = (item: QueryFolder | undefined): string => {
    const sharing = item === undefined ? undefined : folderSharing(item);
    return sharing === undefined
      ? queryText.folderNotShared()
      : sharingTitle(sharing);
  };
  const subtreeHasSharedFolder = [...descendantIds].some(
    (id) => byId(id)?.sharingGroup !== undefined
  );
  const destination = byId(selectedParentId);
  const invalidDestination =
    !folder?.isReceived &&
    (isDestinationDisabled(selectedParentId) ||
      (selectedParentId !== null &&
        (destination === undefined ||
          isDescendant(destination) ||
          (subtreeHasSharedFolder && newSharingId !== null))));
  const reviewRequired = sharingChanges || conflictCount > 0;
  const ownerName = folder?.isReceived
    ? folder.ownerName
    : userInformation.name;
  const systemIconOptions = [
    { id: undefined, name: queryText.defaultFolderIcon() },
    ...Object.keys(icons)
      .filter((key) => key !== 'blank')
      .map((key) => ({ id: `svg:${key}`, name: camelToHuman(key) })),
  ];
  const critterOptions = Object.entries(critterIcons).map(([id, { name }]) => ({
    id: `svg:${id}`,
    name,
  }));
  const renderIconOptions = (
    options: ReadonlyArray<FolderIconOption>
  ): JSX.Element => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1">
      {options.map((option) => (
        <button
          aria-label={queryText.selectFolderIcon({ iconName: option.name })}
          aria-pressed={icon === option.id}
          className="flex h-9 w-9 items-center justify-center rounded border p-1 aria-pressed:border-brand-500 aria-pressed:bg-brand-100 dark:aria-pressed:bg-neutral-700"
          key={option.id ?? 'default'}
          title={option.name}
          type="button"
          onClick={(): void => setIcon(option.id)}
        >
          <QueryFolderIcon
            icon={option.id}
            color={icon === option.id ? color : undefined}
          />
        </button>
      ))}
    </div>
  );
  return (
    <Dialog
      buttons={
        <>
          <Button.DialogClose disabled={pending}>
            {commonText.cancel()}
          </Button.DialogClose>
          {reloadError !== undefined && onRetryReload !== undefined && (
            <Button.Info disabled={pending} onClick={onRetryReload}>
              {queryText.retryFolderReload()}
            </Button.Info>
          )}
          <Button.Info
            disabled={
              trimmedName.length === 0 ||
              pending ||
              reloadError !== undefined ||
              invalidDestination
            }
            onClick={(): void =>
              reviewRequired && !confirmSharing
                ? setConfirmSharing(true)
                : onSave({
                    name: trimmedName,
                    parentId: selectedParentId,
                    icon: icon ?? null,
                    iconColor: color ?? null,
                    ...(reviewRequired
                      ? {
                          confirmSharing: true,
                          previousSharingId,
                          newSharingId,
                          previousSharingGroup:
                            previousFolder?.sharingGroup ?? null,
                          previousSharingScopeId:
                            previousFolder?.sharingScopeId ?? null,
                          newSharingGroup: newFolder?.sharingGroup ?? null,
                          newSharingScopeId: newFolder?.sharingScopeId ?? null,
                          ...(newSharingId === null ? {} : { overwrite: true }),
                        }
                      : {}),
                  })
            }
          >
            {confirmSharing ? commonText.proceed() : commonText.save()}
          </Button.Info>
        </>
      }
      header={
        folder === undefined ? queryText.newFolder() : queryText.editFolder()
      }
      icon={icons.folder}
      onClose={(): void => {
        if (!pending) onClose();
      }}
    >
      {conflictCount > 0 && (
        <p role="status">{queryText.folderMoveConflict()}</p>
      )}
      {reloadError !== undefined && (
        <p role="alert">
          {queryText.folderReloadFailed({ error: reloadError })}
        </p>
      )}
      {confirmSharing ? (
        <div role="alert">
          {sharingChanges && <p>{queryText.folderMoveSharingWarning()}</p>}
          {overwriteConflict && <p>{queryText.folderSharingWarning()}</p>}
          <p>
            {queryText.folderMoveSharingDetails({
              previous: describeSharing(previousFolder),
              next: describeSharing(newFolder),
            })}
          </p>
        </div>
      ) : (
        <fieldset className="flex flex-col gap-4" disabled={pending}>
          <div className="flex flex-col gap-1">
            {folder !== undefined && ownerName !== undefined && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>{queryText.folderOwner({ ownerName })}</span>
                {onTransferOwnership !== undefined && (
                  <Button.LikeLink
                    aria-label={queryText.transferFolderOwnership()}
                    className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium enabled:hover:bg-gray-200 dark:bg-neutral-700 dark:enabled:hover:bg-neutral-600"
                    onClick={onTransferOwnership}
                  >
                    {queryText.transferFolderOwnershipShort()}
                  </Button.LikeLink>
                )}
              </div>
            )}
            <Label.Block>
              {queryText.folderName()}
              <Input.Text
                autoFocus
                maxLength={256}
                required
                value={name}
                onValueChange={setName}
              />
            </Label.Block>
          </div>
          {!folder?.isReceived && (
            <Label.Block>
              {queryText.parentFolder()}
              <Select
                aria-label={queryText.parentFolder()}
                value={parentId}
                onValueChange={setParentId}
              >
                <option disabled={isDestinationDisabled(null)} value="">
                  {queryText.topLevelFolder()}
                </option>
                {folders.map(({ folder: optionFolder, depth }) => (
                  <option
                    disabled={
                      isDescendant(optionFolder) ||
                      (subtreeHasSharedFolder &&
                        sharingAncestorId(optionFolder.id) !== null) ||
                      isDestinationDisabled(optionFolder.id)
                    }
                    key={optionFolder.id}
                    value={optionFolder.id}
                  >
                    {`${'-- '.repeat(depth)}${optionFolder.name}`}
                  </option>
                ))}
              </Select>
            </Label.Block>
          )}
          <fieldset>
            <legend>{queryText.folderIcon()}</legend>
            <div className="mt-1 flex max-h-48 flex-col gap-2 overflow-auto">
              <fieldset>
                <legend className="text-sm">{queryText.systemIcons()}</legend>
                {renderIconOptions(systemIconOptions)}
              </fieldset>
              <fieldset>
                <legend className="text-sm">{queryText.critters()}</legend>
                {renderIconOptions(critterOptions)}
              </fieldset>
            </div>
          </fieldset>
          <fieldset>
            <legend>{queryText.folderIconColor()}</legend>
            <div className="mt-1 flex flex-wrap gap-1">
              {colorChoices.map(({ name, value }) => (
                <button
                  aria-label={queryText.selectFolderIconColor({
                    colorName: name,
                  })}
                  aria-pressed={(color?.toLowerCase() ?? null) === value}
                  className="flex h-6 w-6 items-center justify-center rounded-full outline-offset-1 aria-pressed:outline aria-pressed:outline-2 aria-pressed:outline-brand-500"
                  key={value ?? 'untinted'}
                  title={name}
                  type="button"
                  onClick={(): void => setColor(value ?? undefined)}
                >
                  <span
                    aria-hidden
                    className={`h-5 w-5 rounded-full border border-black/10 ${
                      value === null
                        ? 'bg-white text-gray-700 dark:bg-neutral-800 dark:text-neutral-300'
                        : ''
                    }`}
                    style={
                      value === null
                        ? {
                            backgroundImage:
                              'linear-gradient(135deg, transparent 47%, currentColor 48%, currentColor 52%, transparent 53%)',
                          }
                        : { backgroundColor: value }
                    }
                  />
                </button>
              ))}
            </div>
          </fieldset>
        </fieldset>
      )}
    </Dialog>
  );
}

export type QueryFolderValues = {
  readonly name: string;
  readonly parentId: number | null;
  readonly icon: string | null;
  readonly iconColor: string | null;
  readonly confirmSharing?: boolean;
  readonly previousSharingId?: number | null;
  readonly newSharingId?: number | null;
  readonly previousSharingGroup?: QuerySharingGroup | null;
  readonly previousSharingScopeId?: number | null;
  readonly newSharingGroup?: QuerySharingGroup | null;
  readonly newSharingScopeId?: number | null;
  readonly overwrite?: boolean;
};

export function TransferQueryFolderDialog({
  folder,
  onClose,
  onTransferred,
}: {
  readonly folder: QueryFolder;
  readonly onClose: () => void;
  readonly onTransferred: () => void;
}): JSX.Element {
  const url = `/stored_query/folders/${folder.id}/ownership/`;
  const [options, setOptions] = React.useState<{
    readonly ownerId: number;
    readonly ownerName: string;
    readonly users: RA<{ readonly id: number; readonly name: string }>;
  }>();
  const [ownerId, setOwnerId] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    void ajax<NonNullable<typeof options>>(url, {
      headers: { Accept: 'application/json' },
      waitForPendingGet: true,
      errorMode: 'silent',
    })
      .then(({ data }) => {
        if (active) setOptions(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [url]);

  const transfer = (): void => {
    if (pending || failed || options === undefined || ownerId === '') return;
    setPending(true);
    void ajax(url, {
      method: 'POST',
      errorMode: 'silent',
      headers: { Accept: 'application/json' },
      body: { ownerId: Number(ownerId), expectedOwnerId: options.ownerId },
    })
      .then(onTransferred)
      .catch(() => {
        setPending(false);
        setFailed(true);
      });
  };

  return (
    <Dialog
      className={{ content: 'flex flex-col gap-4' }}
      header={queryText.transferFolderOwnership()}
      icon={icons.folder}
      onClose={(): void => {
        if (!pending) onClose();
      }}
      buttons={
        <>
          <Button.DialogClose disabled={pending}>
            {commonText.cancel()}
          </Button.DialogClose>
          <Button.Info
            disabled={pending || failed || ownerId === ''}
            onClick={transfer}
          >
            {queryText.transferFolderOwnership()}
          </Button.Info>
        </>
      }
    >
      <p className="font-semibold">{folder.name}</p>
      {options !== undefined && (
        <p>{queryText.folderOwner({ ownerName: options.ownerName })}</p>
      )}
      <p>{queryText.folderOwnershipTransferSummary()}</p>
      {failed ? (
        <p role="alert">{queryText.folderOwnershipTransferFailed()}</p>
      ) : options === undefined ? (
        loadingGif
      ) : options.users.length === 0 ? (
        <p>{queryText.noEligibleFolderOwners()}</p>
      ) : (
        <Label.Block>
          {queryText.newFolderOwner()}
          <Select disabled={pending} value={ownerId} onValueChange={setOwnerId}>
            <option value="">{queryText.selectFolderOwner()}</option>
            {options.users.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Label.Block>
      )}
    </Dialog>
  );
}
