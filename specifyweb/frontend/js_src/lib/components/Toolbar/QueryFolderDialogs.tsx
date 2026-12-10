import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { colorChoices, nearestColorChoice } from '../../utils/colors';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { critterIcons } from '../Atoms/CritterIcons';
import { Input, Label } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { fetchCollection } from '../DataModel/collection';
import { tables } from '../DataModel/tables';
import { userInformation } from '../InitialContext/userInformation';
import { loadingGif } from '../Molecules';
import { Dialog } from '../Molecules/Dialog';
import { QueryFolderIcon } from './QueryFolderIcon';
import {
  folderSharing,
  sharingAncestor,
  sharingTitle,
} from './QueryFolderTree';
import type {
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
  folder,
  pending,
  warning,
  conflict,
  onClose,
  onRevoke,
  onShare,
}: {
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
  const [scopes] = useAsyncState<
    RA<
      readonly [
        Extract<QuerySharingGroup, 'collection' | 'discipline' | 'division'>,
        string,
        RA<SharingScopeOption>,
      ]
    >
  >(
    React.useCallback(
      async () =>
        Promise.all([
          fetchCollection('Division', { limit: 0, domainFilter: false }),
          fetchCollection('Discipline', { limit: 0, domainFilter: false }),
          fetchCollection('Collection', { limit: 0, domainFilter: false }),
        ]).then(([divisions, disciplines, collections]) => [
          [
            'division',
            tables.Division.label,
            divisions.records.map(({ id, name: divisionName }) => ({
              id,
              name: divisionName ?? '',
            })),
          ],
          [
            'discipline',
            tables.Discipline.label,
            disciplines.records.map(({ id, name: disciplineName }) => ({
              id,
              name: disciplineName ?? '',
            })),
          ],
          [
            'collection',
            tables.Collection.label,
            collections.records.map(({ id, collectionName }) => ({
              id,
              name: collectionName ?? '',
            })),
          ],
        ]),
      []
    ),
    false
  );
  return (
    <Dialog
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
          <Button.DialogClose disabled={pending}>
            {commonText.cancel()}
          </Button.DialogClose>
          {confirmRevoke ? (
            <Button.Danger disabled={pending} onClick={onRevoke}>
              {queryText.revokeQuerySharing()}
            </Button.Danger>
          ) : reviewWarning ? (
            <Button.Warning
              disabled={pending}
              onClick={(): void =>
                isShared ? submitSharing() : setReviewWarning(false)
              }
            >
              {commonText.proceed()}
            </Button.Warning>
          ) : (
            <>
              {isShared && (
                <Button.Danger
                  disabled={pending}
                  onClick={(): void => setConfirmRevoke(true)}
                >
                  {queryText.revokeQuerySharing()}
                </Button.Danger>
              )}
              <Button.Success
                disabled={pending || selection.group === undefined}
                onClick={(): void => {
                  if (selection.group === undefined) return;
                  if (isShared && warning) setReviewWarning(true);
                  else submitSharing();
                }}
              >
                {commonText.save()}
              </Button.Success>
            </>
          )}
        </>
      }
    >
      {conflict && <p role="status">{queryText.folderSharingConflict()}</p>}
      {confirmRevoke ? (
        <p>{queryText.revokeFolderSharingDescription()}</p>
      ) : reviewWarning ? (
        <p role="alert">{queryText.folderSharingWarning()}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p>{queryText.folderSharingDescription()}</p>
          <Label.Inline>
            <Input.Radio
              name={name}
              checked={selection.group === 'everyone'}
              onChange={(): void => setSelection({ group: 'everyone' })}
            />
            {queryText.shareWithEveryone()}
          </Label.Inline>
          <Label.Inline>
            <Input.Radio
              name={name}
              checked={selection.group === 'admins'}
              onChange={(): void => setSelection({ group: 'admins' })}
            />
            {queryText.shareWithAdmins()}
          </Label.Inline>
          {scopes === undefined
            ? loadingGif
            : scopes.map(([group, label, options]) =>
                options.length === 0 ? undefined : (
                  <section className="flex flex-col gap-2" key={group}>
                    <h3 className="font-semibold">{label}</h3>
                    {options.map((option) => (
                      <Label.Inline key={option.id}>
                        <Input.Radio
                          name={name}
                          checked={
                            selection.group === group &&
                            selection.scope?.id === option.id
                          }
                          onChange={(): void =>
                            setSelection({ group, scope: option })
                          }
                        />
                        {queryText.shareWithScope({ scopeName: option.name })}
                      </Label.Inline>
                    ))}
                  </section>
                )
              )}
        </div>
      )}
    </Dialog>
  );
}

export function MoveQueryToFolderDialog({
  folders,
  queryName,
  pending,
  submitting = false,
  sharingConflict = false,
  overwriteRequested = false,
  isShared,
  isPersonal,
  currentSharingFolder,
  onClose,
  onMove,
}: {
  readonly folders: RA<QueryFolderOption>;
  readonly queryName: string;
  readonly pending: boolean;
  readonly submitting?: boolean;
  readonly sharingConflict?: boolean;
  readonly overwriteRequested?: boolean;
  readonly isShared: boolean;
  readonly isPersonal: boolean;
  readonly currentSharingFolder: QueryFolder | undefined;
  readonly onClose: () => void;
  readonly onMove: (folderId: number | null, overwrite: boolean) => void;
}): JSX.Element {
  const [folderId, setFolderId] = React.useState('');
  const [confirmSharing, setConfirmSharing] = React.useState(false);
  const allFolders = folders.map(({ folder }) => folder);
  const isSharedMainList = !isPersonal && folderId === 'shared-main';
  const sharingFolderFor = (id: number): QueryFolder | undefined =>
    sharingAncestor(allFolders, id);
  const isDestinationDisabled = (id: number): boolean =>
    isPersonal &&
    !userInformation.isadmin &&
    currentSharingFolder?.id !== sharingFolderFor(id)?.id;
  const selectedFolder = allFolders.find(
    (folder) => folder.id.toString() === folderId
  );
  const cannotMove =
    !isSharedMainList &&
    (selectedFolder === undefined || isDestinationDisabled(selectedFolder.id));
  const destination =
    selectedFolder === undefined
      ? undefined
      : sharingFolderFor(selectedFolder.id);
  const individuallyShared = isShared && currentSharingFolder === undefined;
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
      header={queryText.moveQueryToFolder({ queryName })}
      icon={icons.folder}
      onClose={(): void => {
        if (!submitting) onClose();
      }}
      buttons={
        <>
          <Button.DialogClose disabled={submitting}>
            {commonText.cancel()}
          </Button.DialogClose>
          {confirmSharing ? (
            <Button.Warning
              disabled={pending || cannotMove}
              onClick={(): void =>
                onMove(isSharedMainList ? null : Number(folderId), overwrite)
              }
            >
              {commonText.proceed()}
            </Button.Warning>
          ) : (
            <Button.Info
              disabled={cannotMove || pending}
              onClick={(): void => {
                if (sharingChanges) setConfirmSharing(true);
                else onMove(isSharedMainList ? null : Number(folderId), false);
              }}
            >
              {queryText.moveQuery()}
            </Button.Info>
          )}
        </>
      }
    >
      {sharingConflict && <p role="alert">{queryText.queryMoveConflict()}</p>}
      {confirmSharing ? (
        <div role="alert">
          <p>{queryText.queryMoveAudienceWarning()}</p>
          <p>{destinationAudience}</p>
          {overwrite && <p>{queryText.folderSharingWarning()}</p>}
        </div>
      ) : pending && folders.length === 0 ? (
        loadingGif
      ) : folders.length === 0 && isPersonal ? (
        <p>{queryText.noFolders()}</p>
      ) : (
        <>
          <Label.Block>
            {queryText.folders()}
            <select
              className="w-full rounded border border-gray-300 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-800"
              value={folderId}
              disabled={pending}
              onChange={(event): void => setFolderId(event.target.value)}
            >
              <option value="">{queryText.chooseFolder()}</option>
              {!isPersonal && (
                <option value="shared-main">{queryText.sharedQueries()}</option>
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
            </select>
          </Label.Block>
          {folderId !== '' && <p>{destinationAudience}</p>}
        </>
      )}
    </Dialog>
  );
}

export function CreateQueryFolderDialog({
  conflictCount = 0,
  overwriteConflict = false,
  folders,
  folder,
  pending,
  reloadError,
  onClose,
  onSave,
  onRetryReload,
}: {
  readonly folders: RA<QueryFolderOption>;
  readonly folder?: QueryFolder;
  readonly conflictCount?: number;
  readonly overwriteConflict?: boolean;
  readonly pending: boolean;
  readonly reloadError?: string;
  readonly onClose: () => void;
  readonly onSave: (values: QueryFolderValues) => void;
  readonly onRetryReload?: () => void;
}): JSX.Element {
  const [name, setName] = React.useState(folder?.name ?? '');
  const [parentId, setParentId] = React.useState(
    folder?.parentId?.toString() ?? ''
  );
  const [icon, setIcon] = React.useState<string | undefined>(
    folder?.icon?.startsWith('svg:') ? folder.icon : undefined
  );
  const [color, setColor] = React.useState<string | undefined>(
    folder?.iconColor === undefined
      ? undefined
      : nearestColorChoice(folder.iconColor)
  );
  const [search, setSearch] = React.useState('');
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
  const isDestinationDisabled = (id: number | null): boolean =>
    folder?.section === 'personal' &&
    !userInformation.isadmin &&
    previousSharingId !== sharingAncestorId(id);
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
    isDestinationDisabled(selectedParentId) ||
    (selectedParentId !== null &&
      (destination === undefined ||
        isDescendant(destination) ||
        (subtreeHasSharedFolder && newSharingId !== null)));
  const reviewRequired = sharingChanges || conflictCount > 0;
  const filterIconOptions = (
    options: ReadonlyArray<FolderIconOption>
  ) =>
    options.filter(({ name: iconName }) =>
      iconName.toLowerCase().includes(search.trim().toLowerCase())
    );
  const systemIconOptions = filterIconOptions([
    { id: undefined, name: queryText.defaultFolderIcon() },
    ...Object.keys(icons).map((key) => ({ id: `svg:${key}`, name: key })),
  ]);
  const critterOptions = filterIconOptions(
    Object.entries(critterIcons).map(([id, { name }]) => ({
      id: `svg:${id}`,
      name,
    }))
  );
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
          <Label.Block>
            {queryText.parentFolder()}
            <select
              aria-label={queryText.parentFolder()}
              className="w-full rounded border border-gray-300 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-800"
              value={parentId}
              onChange={(event): void => setParentId(event.target.value)}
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
            </select>
          </Label.Block>
          <Label.Block>
            {queryText.searchFolderIcons()}
            <Input.Text value={search} onValueChange={setSearch} />
          </Label.Block>
          <fieldset>
            <legend>{queryText.folderIcon()}</legend>
            <div className="mt-1 flex max-h-48 flex-col gap-2 overflow-auto">
              {systemIconOptions.length > 0 && (
                <fieldset>
                  <legend className="text-sm">
                    {queryText.systemIcons()}
                  </legend>
                  {renderIconOptions(systemIconOptions)}
                </fieldset>
              )}
              {critterOptions.length > 0 && (
                <fieldset>
                  <legend className="text-sm">{queryText.critters()}</legend>
                  {renderIconOptions(critterOptions)}
                </fieldset>
              )}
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
