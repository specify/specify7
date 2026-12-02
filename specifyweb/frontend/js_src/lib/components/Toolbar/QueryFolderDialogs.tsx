import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Input, Label } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { fetchCollection } from '../DataModel/collection';
import { tables } from '../DataModel/tables';
import { loadingGif } from '../Molecules';
import { Dialog } from '../Molecules/Dialog';
import type {
  QueryFolder,
  QueryFolderOption,
  QuerySharingGroup,
  SharingScopeOption,
} from './QueryFolderTree';

export function ShareQueryFolderDialog({
  folder,
  pending,
  warning,
  onClose,
  onRevoke,
  onShare,
}: {
  readonly folder: QueryFolder;
  readonly pending: boolean;
  readonly warning: boolean;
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
    readonly group: QuerySharingGroup;
    readonly scope?: SharingScopeOption;
  }>({
    group: folder.sharingGroup ?? 'everyone',
    scope:
      folder.sharingScopeId === undefined
        ? undefined
        : { id: folder.sharingScopeId, name: folder.sharingScopeName ?? '' },
  });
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
                isShared
                  ? onShare(selection.group, selection.scope)
                  : setReviewWarning(false)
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
                disabled={pending}
                onClick={(): void =>
                  isShared && warning
                    ? setReviewWarning(true)
                    : onShare(selection.group, selection.scope)
                }
              >
                {commonText.save()}
              </Button.Success>
            </>
          )}
        </>
      }
    >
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
  isShared,
  sharedFolderIds,
  onClose,
  onMove,
}: {
  readonly folders: RA<QueryFolderOption>;
  readonly queryName: string;
  readonly pending: boolean;
  readonly isShared: boolean;
  readonly sharedFolderIds: RA<number>;
  readonly onClose: () => void;
  readonly onMove: (folderId: number, overwrite: boolean) => void;
}): JSX.Element {
  const [folderId, setFolderId] = React.useState('');
  const [confirmOverwrite, setConfirmOverwrite] = React.useState(false);
  return (
    <Dialog
      header={queryText.moveQueryToFolder({ queryName })}
      icon={icons.folder}
      onClose={onClose}
      buttons={
        <>
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          {confirmOverwrite ? (
            <Button.Warning
              disabled={pending}
              onClick={(): void => onMove(Number(folderId), true)}
            >
              {commonText.proceed()}
            </Button.Warning>
          ) : (
            <Button.Info
              disabled={folderId === '' || pending}
              onClick={(): void => {
                if (isShared && sharedFolderIds.includes(Number(folderId)))
                  setConfirmOverwrite(true);
                else onMove(Number(folderId), false);
              }}
            >
              {queryText.moveQuery()}
            </Button.Info>
          )}
        </>
      }
    >
      {confirmOverwrite ? (
        <p role="alert">{queryText.folderSharingWarning()}</p>
      ) : folders.length === 0 ? (
        <p>{queryText.noFolders()}</p>
      ) : (
        <Label.Block>
          {queryText.folders()}
          <select
            className="w-full rounded border border-gray-300 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-800"
            value={folderId}
            disabled={pending}
            onChange={(event): void => setFolderId(event.target.value)}
          >
            <option value="">{queryText.chooseFolder()}</option>
            {folders.map(({ folder, depth }) => (
              <option key={folder.id} value={folder.id}>
                {`${'-- '.repeat(depth)}${folder.name}`}
              </option>
            ))}
          </select>
        </Label.Block>
      )}
    </Dialog>
  );
}

export function CreateQueryFolderDialog({
  folders,
  onClose,
  onCreate,
}: {
  readonly folders: RA<QueryFolderOption>;
  readonly onClose: () => void;
  readonly onCreate: (name: string, parentId: number | null) => void;
}): JSX.Element {
  const [name, setName] = React.useState('');
  const [parentId, setParentId] = React.useState('');
  const trimmedName = name.trim();

  return (
    <Dialog
      buttons={
        <>
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          <Button.Info
            disabled={trimmedName.length === 0}
            onClick={(): void =>
              onCreate(trimmedName, parentId === '' ? null : Number(parentId))
            }
          >
            {commonText.save()}
          </Button.Info>
        </>
      }
      header={queryText.newFolder()}
      icon={icons.folder}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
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
            <option value="">{queryText.topLevelFolder()}</option>
            {folders.map(({ folder, depth }) => (
              <option key={folder.id} value={folder.id}>
                {`${'-- '.repeat(depth)}${folder.name}`}
              </option>
            ))}
          </select>
        </Label.Block>
      </div>
    </Dialog>
  );
}
