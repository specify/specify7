import React from 'react';

import { commonText } from '../../localization/common';
import { interactionsText } from '../../localization/interactions';
import { queryText } from '../../localization/query';
import { localized } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { DataEntry } from '../Atoms/DataEntry';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { LoadingContext } from '../Core/Contexts';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { idFromUrl } from '../DataModel/resource';
import { deserializeResource } from '../DataModel/serializers';
import { getTableById } from '../DataModel/tables';
import type { SpQuery } from '../DataModel/types';
import { userInformation } from '../InitialContext/userInformation';
import { DateElement } from '../Molecules/DateElement';
import { Dialog } from '../Molecules/Dialog';
import {
  resourceListClassNames,
  ResourceListName,
} from '../Molecules/ResourceListTable';
import { QueryEditButton } from '../QueryBuilder/Edit';
import { cloneSharedQuery } from '../QueryBuilder/Save';
import { useQueryRefresh } from '../QueryBuilder/useQueryRefresh';

import { QueryFolderIcon } from './QueryFolderIcon';
import { folderIconDisplayColor, type QueryFolder } from './QueryFolderTree';

export type CloneState = {
  readonly confirmClone: boolean;
  readonly clonePending: boolean;
};

export function QueryList({
  query,
  folder,
  darkMode = false,
  getQuerySelectCallback,
  isReadOnly,
  canClone = false,
  cloneState: { confirmClone, clonePending },
  onCloneStateChange: handleCloneStateChange,
  onMoveToFolder,
  isFavorite = false,
  favoritePending = false,
  onFavorite,
  canRemoveFavorite = false,
  archivePending = false,
  onArchive,
  isArchived = false,
  isShared = false,
  isSharedWithPeople = false,
  onSharingChange,
}: {
  readonly folder?: QueryFolder;
  readonly darkMode?: boolean;
  readonly query: SerializedResource<SpQuery>;
  readonly getQuerySelectCallback?: (
    query: SerializedResource<SpQuery>
  ) => string | (() => void);
  readonly isReadOnly: boolean;
  readonly canClone?: boolean;
  readonly cloneState: CloneState;
  readonly onCloneStateChange: (state: Partial<CloneState>) => void;
  readonly onMoveToFolder?: () => void;
  readonly isFavorite?: boolean;
  readonly favoritePending?: boolean;
  readonly onFavorite?: () => void;
  readonly canRemoveFavorite?: boolean;
  readonly archivePending?: boolean;
  readonly onArchive?: () => void;
  readonly isArchived?: boolean;
  readonly isShared?: boolean;
  readonly isSharedWithPeople?: boolean;
  readonly onSharingChange?: () => void;
}): JSX.Element {
  const loading = React.useContext(LoadingContext);
  const listResource = React.useMemo(() => deserializeResource(query), [query]);
  const [editingResource, setEditingResource] =
    React.useState<SpecifyResource<SpQuery>>();
  React.useEffect(() => {
    if (isReadOnly) setEditingResource(undefined);
  }, [isReadOnly]);
  const queryResource = editingResource ?? listResource;
  const { refreshQuery, conflictDialog } = useQueryRefresh(queryResource);
  const callBack =
    getQuerySelectCallback?.(query) ?? `/specify/query/${query.id}/`;
  const queryName = (
    <ResourceListName
      name={query.name}
      tableName={getTableById(query.contextTableId).name}
    />
  );
  const folderActionLabel =
    idFromUrl(query.specifyUser) === userInformation.id
      ? queryText.manageQueryFolderAndSharing({ queryName: query.name })
      : queryText.moveQueryToFolder({ queryName: query.name });

  return (
    <>
      <tr title={query.remarks ?? undefined}>
        <td className={resourceListClassNames.cell}>
          <div className="flex min-w-0 items-center gap-1">
            {typeof callBack === 'string' ? (
              <Link.Default
                className={resourceListClassNames.nameLink}
                href={callBack}
              >
                {queryName}
              </Link.Default>
            ) : (
              <Button.LikeLink
                className={resourceListClassNames.nameLink}
                onClick={callBack}
              >
                {queryName}
              </Button.LikeLink>
            )}
            {isShared && (
              <span
                role="img"
                aria-label={queryText.queryIsShared()}
                className="shrink-0 text-gray-600 dark:text-neutral-400 [&>svg]:h-4 [&>svg]:w-4"
                title={queryText.queryIsShared()}
              >
                {icons.share}
              </span>
            )}
            {canClone && (
              <DataEntry.Clone
                aria-label={queryText.cloneSharedQuery()}
                className={`${resourceListClassNames.action} shrink-0 print:hidden`}
                onClick={(): void =>
                  handleCloneStateChange({ confirmClone: true })
                }
              />
            )}
          </div>
        </td>
        <td className={`hidden sm:table-cell ${resourceListClassNames.date}`}>
          <DateElement compact date={query.timestampCreated} />
        </td>
        <td className={`hidden sm:table-cell ${resourceListClassNames.date}`}>
          {typeof query.timestampModified === 'string' && (
            <DateElement compact date={query.timestampModified} />
          )}
        </td>
        <td className={resourceListClassNames.actions}>
          {!isReadOnly && (
            <QueryEditButton
              className={`${resourceListClassNames.action} print:hidden`}
              queryResource={queryResource}
              onOpenChange={(isOpen): void =>
                setEditingResource(isOpen ? queryResource : undefined)
              }
              onRefresh={(minimumVersion?: number): void => {
                refreshQuery(minimumVersion);
                onSharingChange?.();
              }}
            />
          )}
          {onMoveToFolder !== undefined &&
            (folder === undefined || isSharedWithPeople ? (
              <Button.Icon
                aria-label={folderActionLabel}
                className={resourceListClassNames.action}
                icon={isSharedWithPeople ? 'users' : 'folder'}
                title={folderActionLabel}
                onClick={onMoveToFolder}
              />
            ) : (
              <Button.LikeLink
                aria-label={folderActionLabel}
                className={`icon rounded ${resourceListClassNames.action}`}
                title={localized(folder.name)}
                onClick={onMoveToFolder}
              >
                <span className="h-4 w-4 shrink-0">
                  <QueryFolderIcon
                    icon={folder.icon}
                    color={
                      folder.iconColor === undefined
                        ? undefined
                        : folderIconDisplayColor(folder.iconColor, darkMode, true)
                    }
                  />
                </span>
              </Button.LikeLink>
            ))}
          <Button.Icon
            aria-pressed={isFavorite}
            className={`${resourceListClassNames.action} aria-handled ${
              isFavorite
                ? '!text-amber-700 enabled:hover:!text-amber-700 disabled:!text-amber-700 dark:!text-yellow-300 dark:enabled:hover:!text-yellow-300 dark:disabled:!text-yellow-300'
                : ''
            }`}
            disabled={(isFavorite && !canRemoveFavorite) || favoritePending}
            icon="star"
            title={
              isFavorite && canRemoveFavorite
                ? queryText.removeFavoriteQuery({ queryName: query.name })
                : isFavorite
                  ? queryText.favoritedQuery({ queryName: query.name })
                  : queryText.favoriteQuery({ queryName: query.name })
            }
            onClick={onFavorite}
          />
          <Button.Icon
            className={resourceListClassNames.action}
            disabled={archivePending}
            icon={isArchived ? 'restore' : 'archive'}
            title={
              isArchived
                ? queryText.restoreQuery({ queryName: query.name })
                : queryText.archiveQuery({ queryName: query.name })
            }
            onClick={onArchive}
          />
        </td>
      </tr>
      {conflictDialog}
      {confirmClone && (
        <Dialog
          buttons={
            <>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
              <Button.Success
                disabled={clonePending}
                onClick={(): void => {
                  handleCloneStateChange({ clonePending: true });
                  loading(
                    cloneSharedQuery(deserializeResource(query))
                      .then(() =>
                        handleCloneStateChange({ confirmClone: false })
                      )
                      .finally(() =>
                        handleCloneStateChange({ clonePending: false })
                      )
                  );
                }}
              >
                {interactionsText.continue()}
              </Button.Success>
            </>
          }
          header={queryText.cloneSharedQuery()}
          onClose={(): void => handleCloneStateChange({ confirmClone: false })}
        >
          <p>{queryText.confirmCloneSharedQuery({ queryName: query.name })}</p>
        </Dialog>
      )}
    </>
  );
}
