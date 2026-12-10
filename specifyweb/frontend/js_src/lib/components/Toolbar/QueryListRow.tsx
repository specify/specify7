import React from 'react';

import { commonText } from '../../localization/common';
import { interactionsText } from '../../localization/interactions';
import { queryText } from '../../localization/query';
import { Button } from '../Atoms/Button';
import { DataEntry } from '../Atoms/DataEntry';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { LoadingContext } from '../Core/Contexts';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { deserializeResource } from '../DataModel/serializers';
import { getTableById } from '../DataModel/tables';
import type { SpQuery } from '../DataModel/types';
import { DateElement } from '../Molecules/DateElement';
import { Dialog } from '../Molecules/Dialog';
import {
  resourceListClassNames,
  ResourceListName,
} from '../Molecules/ResourceListTable';
import { QueryEditButton } from '../QueryBuilder/Edit';
import { cloneSharedQuery } from '../QueryBuilder/Save';
import { useQueryRefresh } from '../QueryBuilder/useQueryRefresh';

export type CloneState = {
  readonly confirmClone: boolean;
  readonly clonePending: boolean;
};

export function QueryList({
  query,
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
  onSharingChange,
}: {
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
        <td className={resourceListClassNames.date}>
          <DateElement compact date={query.timestampCreated} />
        </td>
        <td className={resourceListClassNames.date}>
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
          <Button.Icon
            className={resourceListClassNames.action}
            icon="folder"
            title={queryText.moveQueryToFolder({ queryName: query.name })}
            onClick={onMoveToFolder}
          />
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
