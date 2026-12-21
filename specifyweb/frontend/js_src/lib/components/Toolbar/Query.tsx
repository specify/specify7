/**
 * Display a list of queries
 */

import React from 'react';
import { useOutletContext } from 'react-router';

import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { f } from '../../utils/functools';
import type { RA } from '../../utils/types';
import { ajax } from '../../utils/ajax';
import { Http } from '../../utils/ajax/definitions';
import { raise } from '../Errors/Crash';
import { Button } from '../Atoms/Button';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { fetchCollection } from '../DataModel/collection';
import type { SerializedCollection } from '../DataModel/collection';
import { backendFilter, getField } from '../DataModel/helpers';
import type { SerializedResource } from '../DataModel/helperTypes';
import { idFromUrl, resourceEvents } from '../DataModel/resource';
import { tables } from '../DataModel/tables';
import type { SpQuery } from '../DataModel/types';
import { userInformation } from '../InitialContext/userInformation';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { usePaginator } from '../Molecules/Paginator';
import { ResourceListTable } from '../Molecules/ResourceListTable';
import { useSortConfig } from '../Molecules/Sorting';
import {
  hasPermission,
  hasTablePermission,
  hasToolPermission,
} from '../Permissions/helpers';
import { useDarkMode } from '../Preferences/Hooks';
import { QuerySharingActions } from '../QueryBuilder/Share';
import { OverlayContext } from '../Router/Router';
import { SafeOutlet } from '../Router/RouterUtils';
import { DialogListSkeleton } from '../SkeletonLoaders/DialogList';
import { QueryTablesWrapper } from './QueryTablesWrapper';
import {
  CreateQueryFolderDialog,
  MoveQueryToFolderDialog,
  ShareQueryFolderDialog,
  TransferQueryFolderDialog,
} from './QueryFolderDialogs';
import type { QueryFolderValues } from './QueryFolderDialogs';
import {
  flattenQueryFolders,
  FolderNameIcon,
  folderSharing,
  organizeQueryFolders,
  QueryFolderTree,
  selectedQueryNavigationClassName,
  sharingAncestor,
  sharingBadge,
  sharingTitle,
} from './QueryFolderTree';
import type {
  FolderSharingPermissions,
  QueryFolder,
  QuerySharingGroup,
  SharingScopeOption,
} from './QueryFolderTree';
import { QueryList } from './QueryListRow';
import type { CloneState } from './QueryListRow';
import { ResizableQueryList } from './ResizableQueryList';

export { QueryList } from './QueryListRow';

function moveSharingState(folder: QueryFolder | undefined) {
  return folder === undefined
    ? null
    : {
        id: folder.id,
        group: folder.sharingGroup,
        scopeId: folder.sharingScopeId ?? null,
      };
}

export function QueriesOverlay(): JSX.Element {
  const handleClose = React.useContext(OverlayContext);
  return (
    <SafeOutlet<QueryListContextType>
      getQuerySelectCallback={undefined}
      newQueryUrl="/specify/overlay/queries/new/"
      onClose={handleClose}
    />
  );
}

export type QueryListContextType = {
  readonly newQueryUrl: string;
  readonly onClose: () => void;
  readonly getQuerySelectCallback?: (
    query: SerializedResource<SpQuery>
  ) => string | (() => void);
  readonly children?: (props: {
    readonly totalCount: number | undefined;
    readonly records: RA<SerializedResource<SpQuery>> | undefined;
    readonly children: JSX.Element;
    readonly dialog: (children: JSX.Element) => JSX.Element;
  }) => JSX.Element;
  readonly filters?: {
    readonly specifyUser: number;
    readonly contextTableId: number;
  };
};

export function QueryListOutlet(): JSX.Element {
  const props = useOutletContext<QueryListContextType>();
  return <QueryListDialog {...props} />;
}

const defaultChildren: Exclude<QueryListContextType['children'], undefined> = ({
  children,
  dialog,
}): JSX.Element =>
  children === undefined ? (
    <Dialog
      buttons={<Button.DialogClose>{commonText.cancel()}</Button.DialogClose>}
      header={queryText.queries()}
      icon={icons.documentSearch}
      onClose={f.never()}
    >
      <DialogListSkeleton />
    </Dialog>
  ) : (
    dialog(children)
  );

const defaultCloneState: CloneState = {
  confirmClone: false,
  clonePending: false,
};

const queryNavigationItemClassName =
  'flex min-h-7 w-full items-center gap-2 rounded-md px-2 py-0.5 text-left text-sm [&>svg]:h-4 [&>svg]:w-4';
const queryNavigationHoverClassName =
  'enabled:hover:bg-gray-50 enabled:hover:text-gray-900 dark:enabled:hover:bg-neutral-800 dark:enabled:hover:text-white';

export function QueryListDialog({
  newQueryUrl,
  onClose: handleClose,
  getQuerySelectCallback,
  children = defaultChildren,
  filters,
}: QueryListContextType): JSX.Element {
  const [sortConfig, handleSort] = useSortConfig(
    'listOfQueries',
    'name',
    false
  );

  const { paginator, limit, offset, currentPage } =
    usePaginator('queryBuilder');
  const darkMode = useDarkMode();

  const orderBy = `${sortConfig.ascending ? '' : '-'}${
    sortConfig.sortField
  }` as const;

  const [search, setSearch] = React.useState('');
  const searchFilter = search.trim();
  const [section, setSection] = React.useState<'personal' | 'shared'>(
    'personal'
  );
  const [showFavorites, setShowFavorites] = React.useState(false);
  const [showArchive, setShowArchive] = React.useState(false);
  const [archivePendingIds, setArchivePendingIds] = React.useState<RA<number>>(
    []
  );
  const [favoriteIds, setFavoriteIds] = React.useState<
    RA<number> | undefined
  >();
  const favoriteRevision = React.useRef(0);
  const [favoriteRefreshToken, setFavoriteRefreshToken] = React.useState(0);
  const [sharedOwnedIds, setSharedOwnedIds] = React.useState<
    RA<number> | undefined
  >();
  const [favoritePendingIds, setFavoritePendingIds] = React.useState<
    RA<number>
  >([]);
  const [selectedFolderId, setSelectedFolderId] = React.useState<number | null>(
    null
  );
  const [refreshToken, setRefreshToken] = React.useState(0);
  const [sharingRefreshToken, setSharingRefreshToken] = React.useState(0);
  const [moveConflictRevision, setMoveConflictRevision] = React.useState(0);
  const [folderRefreshToken, setFolderRefreshToken] = React.useState(0);
  const [cloneStates, setCloneStates] = React.useState<
    Readonly<Record<number, CloneState>>
  >({});
  const [sharingPermissions, setSharingPermissions] =
    React.useState<FolderSharingPermissions>();
  const [folders, setFolders] = React.useState<RA<QueryFolder> | undefined>();
  const [queryFolders, setQueryFolders] = React.useState<
    Readonly<Record<string, number>>
  >({});
  const [foldersLoading, setFoldersLoading] = React.useState(true);
  const [folderReloadError, setFolderReloadError] = React.useState<string>();
  const folderRevision = React.useRef(0);
  const [isCreatingFolder, setIsCreatingFolder] = React.useState(false);
  const [canTransferFolderOwnership, setCanTransferFolderOwnership] =
    React.useState(false);
  const [transferringFolder, setTransferringFolder] =
    React.useState<QueryFolder>();
  const [editingFolder, setEditingFolder] = React.useState<QueryFolder>();
  const [folderSavePending, setFolderSavePending] = React.useState(false);
  const [movingQuery, setMovingQuery] = React.useState<
    SerializedResource<SpQuery> | undefined
  >();
  const [movePending, setMovePending] = React.useState(false);
  const [folderConflictCount, setFolderConflictCount] = React.useState(0);
  const [folderOverwriteRevision, setFolderOverwriteRevision] =
    React.useState<string>();
  const [moveSourceId, setMoveSourceId] = React.useState<number | null>();
  const [reviewedRecipientIds, setReviewedRecipientIds] =
    React.useState<RA<number>>();
  const [moveSharingConflict, setMoveSharingConflict] = React.useState(false);
  const latestSharingRequest = React.useRef(0);
  const [sharingFolder, setSharingFolder] = React.useState<{
    readonly folder: QueryFolder;
    readonly requestId: number;
    readonly conflictCount: number;
    readonly overwriteRevision: string | null;
  }>();
  const [folderSharingPending, setFolderSharingPending] = React.useState(false);
  const ownerId = filters?.specifyUser ?? userInformation.id;
  const fetchQueries = React.useCallback(
    async (waitForPendingGet = false) =>
      fetchCollection(
        'SpQuery',
        {
          limit,
          domainFilter: false,
          ...(showArchive || showFavorites || section === 'shared'
            ? { contextTableId: filters?.contextTableId }
            : { ...filters, specifyUser: ownerId }),
          offset,
          orderBy,
        },
        {
          query_archive: showArchive ? 'true' : 'false',
          ...(showArchive
            ? {}
            : showFavorites
              ? { query_favorites: 'true' }
              : {
                  ...(selectedFolderId === null
                    ? {}
                    : { query_folder_section: section }),
                  ...(selectedFolderId === null
                    ? {}
                    : { query_folder_id: selectedFolderId }),
                  query_sharing:
                    section === 'personal' ? 'owned' : 'all_shared',
                }),
          ...(searchFilter === ''
            ? {}
            : backendFilter('name').caseInsensitiveContains(searchFilter)),
        },
        // Archive and sharing changes use separate URLs from the query list.
        { cache: 'no-store', waitForPendingGet }
      ),
    [
      filters,
      ownerId,
      limit,
      offset,
      orderBy,
      searchFilter,
      section,
      selectedFolderId,
      showFavorites,
      showArchive,
    ]
  );
  const [data, setData] = React.useState<
    SerializedCollection<SpQuery> | undefined
  >(undefined);
  const lastFetchQueries = React.useRef(fetchQueries);
  const lastRefreshToken = React.useRef(refreshToken);
  React.useLayoutEffect(() => {
    const isRefresh = lastRefreshToken.current !== refreshToken;
    lastRefreshToken.current = refreshToken;
    if (lastFetchQueries.current !== fetchQueries) {
      lastFetchQueries.current = fetchQueries;
      setData(undefined);
    }

    let isCurrent = true;
    void fetchQueries(isRefresh)
      .then((newData) => {
        if (isCurrent) setData(newData);
      })
      .catch(raise);
    return (): void => {
      isCurrent = false;
    };
  }, [fetchQueries, refreshToken]);

  React.useEffect(
    () =>
      resourceEvents.on('deleted', (resource) => {
        if (resource.specifyTable.name !== 'SpQuery' || data === undefined)
          return;
        setRefreshToken((token) => token + 1);
      }),
    [data]
  );

  React.useEffect(() => {
    const refreshList = (): void => {
      setRefreshToken((token) => token + 1);
      setFolderRefreshToken((token) => token + 1);
    };
    let lastReturnRefresh: { type: string; time: number } | undefined;
    const refreshOnReturn = (event: Event): void => {
      if (document.visibilityState !== 'visible') return;
      const time = performance.now();
      if (
        lastReturnRefresh !== undefined &&
        lastReturnRefresh.type !== event.type &&
        time - lastReturnRefresh.time < 100
      )
        return;
      lastReturnRefresh = { type: event.type, time };
      refreshList();
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    const interval =
      showFavorites || section === 'shared'
        ? window.setInterval(refreshList, 30_000)
        : undefined;
    return () => {
      if (interval !== undefined) window.clearInterval(interval);
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [section, showFavorites]);

  React.useEffect(() => {
    let isCurrent = true;
    setSharedOwnedIds(undefined);
    void ajax<{ readonly queryIds: RA<number> }>(
      '/stored_query/shared-owned/',
      {
        headers: { Accept: 'application/json' },
        waitForPendingGet: refreshToken > 0 || sharingRefreshToken > 0,
      }
    )
      .then(({ data: { queryIds } }) => {
        if (isCurrent) setSharedOwnedIds(queryIds);
      })
      .catch(raise);
    return (): void => {
      isCurrent = false;
    };
  }, [refreshToken, sharingRefreshToken]);

  React.useEffect(() => {
    let isCurrent = true;
    const revision = favoriteRevision.current;
    void ajax<{ readonly queryIds: RA<number> }>('/stored_query/favorites/', {
      headers: { Accept: 'application/json' },
      waitForPendingGet: refreshToken > 0 || favoriteRefreshToken > 0,
    })
      .then(({ data: { queryIds } }) => {
        if (isCurrent && revision === favoriteRevision.current)
          setFavoriteIds(queryIds);
      })
      .catch(raise);
    return (): void => {
      isCurrent = false;
    };
  }, [refreshToken, favoriteRefreshToken]);

  React.useEffect(() => {
    let isCurrent = true;
    const revision = folderRevision.current;
    setFoldersLoading(true);
    void ajax<{
      readonly folders: RA<QueryFolder>;
      readonly canTransferFolderOwnership?: boolean;
      readonly sharingPermissions?: FolderSharingPermissions;
      readonly queryFolders?: Readonly<Record<string, number>>;
    }>('/stored_query/folders/', {
      headers: { Accept: 'application/json' },
      waitForPendingGet: moveConflictRevision > 0 || folderRefreshToken > 0,
    })
      .then(
        ({
          data: {
            folders: fetchedFolders,
            canTransferFolderOwnership: canTransfer = false,
            sharingPermissions: fetchedSharingPermissions,
            queryFolders: fetchedQueryFolders = {},
          },
        }) => {
          if (isCurrent) {
            if (revision === folderRevision.current) {
              folderRevision.current += 1;
              setFolders(fetchedFolders);
              setCanTransferFolderOwnership(canTransfer);
              setSharingPermissions(fetchedSharingPermissions);
              setQueryFolders(fetchedQueryFolders);
            }
            setFoldersLoading(false);
            setFolderReloadError(undefined);
          }
        }
      )
      .catch((error: unknown) => {
        if (!isCurrent) return;
        setFoldersLoading(false);
        const reloadError =
          error instanceof Error ? error : new Error(String(error));
        setFolderReloadError(reloadError.message);
        raise(reloadError);
      });
    return (): void => {
      isCurrent = false;
    };
  }, [moveConflictRevision, folderRefreshToken]);

  const retryFolderReload = (): void => {
    setFoldersLoading(true);
    setFolderRefreshToken((token) => token + 1);
  };

  React.useEffect(() => {
    if (data === undefined) return;
    const lastPage = Math.max(0, Math.ceil(data.totalCount / limit) - 1);
    if (currentPage[0] > lastPage) currentPage[1](lastPage);
  }, [data, limit, currentPage]);
  React.useEffect(() => {
    if (
      selectedFolderId !== null &&
      folders !== undefined &&
      !folders.some(
        ({ id, section: folderSection }) =>
          id === selectedFolderId && folderSection === section
      )
    ) {
      setSelectedFolderId(null);
      currentPage[1](0);
    }
  }, [currentPage, folders, section, selectedFolderId]);
  const totalCountRef = React.useRef<number | undefined>(undefined);
  totalCountRef.current = data?.totalCount ?? totalCountRef.current;
  const totalCount = totalCountRef.current;

  const isReadOnly = React.useContext(ReadOnlyContext);
  const loading = React.useContext(LoadingContext);
  const foldersById = React.useMemo(
    () => new Map(folders?.map((folder) => [folder.id, folder] as const)),
    [folders]
  );
  const folderTree = React.useMemo(
    () =>
      organizeQueryFolders(
        folders?.filter((folder) => folder.section === section) ?? []
      ),
    [folders, section]
  );
  const folderOptions = React.useMemo(
    () =>
      flattenQueryFolders(folderTree).filter(
        ({ folder }) => !folder.isReceived
      ),
    [folderTree]
  );
  const selectedSharingFolder = React.useMemo(
    () => sharingAncestor(folders ?? [], selectedFolderId),
    [folders, selectedFolderId]
  );
  const movingSection =
    movingQuery !== undefined &&
    idFromUrl(movingQuery.specifyUser) === userInformation.id
      ? 'personal'
      : 'shared';
  const movingFolderId =
    movingQuery === undefined
      ? null
      : (queryFolders[`${movingSection}:${movingQuery.id}`] ??
        (movingSection === section &&
        (selectedFolderId === null ||
          !foldersById.get(selectedFolderId)?.isReceived)
          ? selectedFolderId
          : null));
  const moveSource =
    moveSourceId === undefined
      ? sharingAncestor(folders ?? [], movingFolderId)
      : folders?.find((folder) => folder.id === moveSourceId);
  const selectedFolderSharing =
    selectedSharingFolder === undefined
      ? undefined
      : folderSharing(selectedSharingFolder);
  const handleSaveFolder = (values: QueryFolderValues): void => {
    if (folderSavePending) return;
    setFolderSavePending(true);
    loading(
      ajax<QueryFolder>(
        editingFolder === undefined
          ? '/stored_query/folders/'
          : `/stored_query/folders/${editingFolder.id}/`,
        {
          method: editingFolder === undefined ? 'POST' : 'PUT',
          headers: { Accept: 'application/json' },
          expectedErrors: [Http.CONFLICT],
          body: {
            ...values,
            ...(values.overwrite && folderOverwriteRevision
              ? { overwriteRevision: folderOverwriteRevision }
              : {}),
            ...(editingFolder === undefined ? { section } : {}),
          },
        }
      )
        .then(({ data, response, status }) => {
          if (status === Http.CONFLICT) {
            const revision = response.headers.get('X-Overwrite-Revision');
            setFolderOverwriteRevision(revision ?? undefined);
            if (revision === null) {
              setFolderConflictCount((count) => count + 1);
              setFoldersLoading(true);
              setFolderRefreshToken((token) => token + 1);
            }
            return;
          }
          setFolderConflictCount(0);
          setFolderOverwriteRevision(undefined);
          folderRevision.current += 1;
          setFolders((current) =>
            editingFolder === undefined
              ? [...(current ?? []), data]
              : current?.map((item) =>
                  item.id === data.id
                    ? {
                        ...item,
                        ...data,
                        ...(item.isReceived
                          ? { section: item.section, parentId: item.parentId }
                          : {}),
                        icon: data.icon,
                        iconColor: data.iconColor,
                      }
                    : item
                )
          );
          setIsCreatingFolder(false);
          setEditingFolder(undefined);
          if (values.confirmSharing) setRefreshToken((token) => token + 1);
        })
        .finally(() => setFolderSavePending(false))
    );
  };
  const handleMoveQuery = (
    folderId: number | null,
    overwrite: boolean
  ): void => {
    if (movingQuery === undefined || movePending) return;
    setMovePending(true);
    loading(
      ajax(`/stored_query/query/${movingQuery.id}/folder/`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        expectedErrors: [Http.CONFLICT],
        body: {
          folderId,
          ...(folderId === null ? { section: movingSection } : {}),
          ...(movingSection === 'personal'
            ? {
                sourceSharing: moveSharingState(moveSource),
                destinationSharing: moveSharingState(
                  folderId === null
                    ? undefined
                    : sharingAncestor(folders ?? [], folderId)
                ),
              }
            : {}),
          ...(overwrite ? { overwrite: true, reviewedRecipientIds } : {}),
        },
      })
        .then(({ status, response }) => {
          if (status === Http.CONFLICT) {
            const sourceId = response.headers.get('X-Source-Sharing-Id');
            if (sourceId !== null)
              setMoveSourceId(sourceId === 'null' ? null : Number(sourceId));
            setReviewedRecipientIds(undefined);
            setSharedOwnedIds(undefined);
            setFolders(undefined);
            setSharingRefreshToken((token) => token + 1);
            setMoveConflictRevision((revision) => revision + 1);
            setMoveSharingConflict(true);
            return;
          }
          folderRevision.current += 1;
          setQueryFolders((current) => {
            const updated = { ...current };
            if (folderId === null)
              delete updated[`${movingSection}:${movingQuery.id}`];
            else updated[`${movingSection}:${movingQuery.id}`] = folderId;
            return updated;
          });
          setMovingQuery(undefined);
          setData(undefined);
          setRefreshToken((token) => token + 1);
        })
        .finally(() => setMovePending(false))
    );
  };
  const updateFolderSharing = (folder: QueryFolder): void => {
    folderRevision.current += 1;
    setFolders((current) =>
      current?.map((item) =>
        item.id === folder.id
          ? {
              ...item,
              sharingGroup: folder.sharingGroup,
              sharingScopeId: folder.sharingScopeId,
              sharingScopeName: folder.sharingScopeName,
            }
          : item
      )
    );
  };
  const loadFolderSharing = async (
    folder: QueryFolder,
    requestId: number,
    conflictCount = 0,
    staleRetries = 0
  ): Promise<void> => {
    const revision = folderRevision.current;
    const { data } = await ajax<{
      readonly overwriteRevision: string | null;
      readonly sharingGroup: QuerySharingGroup | null;
      readonly sharingScopeId: number | null;
      readonly sharingScopeName: string | null;
    }>(`/stored_query/folders/${folder.id}/sharing/`, {
      headers: { Accept: 'application/json' },
      waitForPendingGet: conflictCount > 0 || staleRetries > 0,
    });
    if (requestId !== latestSharingRequest.current) return;
    if (revision !== folderRevision.current) {
      if (staleRetries < 2)
        return loadFolderSharing(
          folder,
          requestId,
          conflictCount,
          staleRetries + 1
        );
      setFolderRefreshToken((token) => token + 1);
      return;
    }
    const currentFolder = {
      ...folder,
      sharingGroup: data.sharingGroup ?? undefined,
      sharingScopeId: data.sharingScopeId ?? undefined,
      sharingScopeName: data.sharingScopeName ?? undefined,
    };
    updateFolderSharing(currentFolder);
    setSharingFolder({
      requestId,
      folder: currentFolder,
      overwriteRevision: data.overwriteRevision,
      conflictCount,
    });
  };
  const handleFolderSharing = (folder: QueryFolder): void => {
    latestSharingRequest.current += 1;
    loading(loadFolderSharing(folder, latestSharingRequest.current));
  };
  const saveFolderSharing = (
    group?: QuerySharingGroup,
    scope?: SharingScopeOption
  ): void => {
    if (sharingFolder === undefined || folderSharingPending) return;
    const { folder, overwriteRevision, conflictCount, requestId } =
      sharingFolder;
    setFolderSharingPending(true);
    loading(
      ajax(`/stored_query/folders/${folder.id}/sharing/`, {
        method: group === undefined ? 'DELETE' : 'PUT',
        headers: { Accept: 'application/json' },
        expectedErrors: [Http.CONFLICT],
        body: {
          expectedSharingGroup: folder.sharingGroup ?? null,
          expectedSharingScopeId: folder.sharingScopeId ?? null,
          ...(group === undefined
            ? {}
            : {
                sharingGroup: group,
                ...(scope === undefined ? {} : { sharingScopeId: scope.id }),
                overwrite: overwriteRevision !== null,
                overwriteRevision,
              }),
        },
      })
        .then(async ({ status }) => {
          if (status === Http.CONFLICT) {
            await loadFolderSharing(folder, requestId, conflictCount + 1);
            setFolderRefreshToken((token) => token + 1);
            setRefreshToken((token) => token + 1);
            return;
          }
          updateFolderSharing({
            ...folder,
            sharingGroup: group,
            sharingScopeId: scope?.id,
            sharingScopeName: scope?.name,
          });
          if (requestId === latestSharingRequest.current)
            setSharingFolder(undefined);
          setRefreshToken((token) => token + 1);
        })
        .finally(() => setFolderSharingPending(false))
    );
  };
  const isFavorite = (queryId: number): boolean =>
    showFavorites || (!showArchive && favoriteIds?.includes(queryId) === true);
  const handleFavoriteQuery = (queryId: number): void => {
    const action = isFavorite(queryId) ? 'unfavorite' : 'favorite';
    setFavoritePendingIds((current) => [...current, queryId]);
    loading(
      ajax(`/stored_query/query/${queryId}/${action}/`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      })
        .then(() => {
          favoriteRevision.current += 1;
          setFavoriteIds((current) =>
            action === 'favorite'
              ? [...new Set([...(current ?? []), queryId])]
              : current?.filter((id) => id !== queryId)
          );
          setFavoriteRefreshToken((token) => token + 1);
          if (showFavorites) setData(undefined);
          setRefreshToken((token) => token + 1);
        })
        .finally(() =>
          setFavoritePendingIds((current) =>
            current.filter((id) => id !== queryId)
          )
        )
    );
  };
  const handleArchiveAction = (
    queryId: number,
    action: 'archive' | 'restore'
  ): void => {
    setArchivePendingIds((current) => [...current, queryId]);
    loading(
      ajax(`/stored_query/query/${queryId}/${action}/`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
      })
        .then(() => {
          favoriteRevision.current += 1;
          setFavoriteIds((current) => current?.filter((id) => id !== queryId));
          if (action === 'restore') {
            folderRevision.current += 1;
            setQueryFolders((current) => {
              const updated = { ...current };
              delete updated[`personal:${queryId}`];
              return updated;
            });
            setFolderRefreshToken((token) => token + 1);
          }
          setData(undefined);
          setRefreshToken((token) => token + 1);
        })
        .finally(() =>
          setArchivePendingIds((current) =>
            current.filter((id) => id !== queryId)
          )
        )
    );
  };

  const selectedFolder = folders?.find(({ id }) => id === selectedFolderId);
  const queryColumns = [
    { field: 'name', label: getField(tables.SpQuery, 'name').label },
    {
      field: 'timestampCreated',
      label: commonText.createdDate(),
      className: 'hidden w-28 sm:table-cell',
    },
    {
      field: 'timestampModified',
      label: commonText.modifiedDate(),
      className: 'hidden w-28 sm:table-cell',
    },
  ] as const;

  const content = children({
    totalCount,
    records: data?.records,
    children: (
      <ResizableQueryList>
        <nav
          aria-label={queryText.queries()}
          className="flex h-full w-full min-w-0 flex-col gap-0.5 bg-white pr-2 dark:bg-neutral-900 max-sm:h-auto max-sm:pr-0"
        >
          {(
            [
              ['personal', queryText.yourQueries(), icons.folder],
              ['shared', queryText.sharedQueries(), icons.globe],
            ] as const
          ).map(([value, label, icon]) => (
            <Button.LikeLink
              aria-current={
                !showFavorites &&
                !showArchive &&
                section === value &&
                selectedFolderId === null
                  ? 'page'
                  : undefined
              }
              className={`${queryNavigationItemClassName} ${
                !showFavorites && !showArchive && section === value
                  ? selectedQueryNavigationClassName
                  : queryNavigationHoverClassName
              }`}
              key={value}
              onClick={(): void => {
                currentPage[1](0);
                setIsCreatingFolder(false);
                setMovingQuery(undefined);
                setSelectedFolderId(null);
                setSection(value);
                setShowFavorites(false);
                setShowArchive(false);
              }}
            >
              {icon}
              <span className="min-w-0 truncate" title={label}>
                {label}
              </span>
            </Button.LikeLink>
          ))}
          <hr className="my-1 w-full border-gray-200 dark:border-neutral-700" />
          <section
            aria-label={queryText.folders()}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex items-center justify-between gap-2 px-2">
              <h2 className="text-xs font-semibold text-gray-600 dark:text-neutral-400">
                {queryText.folders()}
              </h2>
              {section === 'personal' &&
                !isReadOnly &&
                hasTablePermission('SpQuery', 'create') && (
                  <Button.Icon
                    aria-label={queryText.addFolder()}
                    className="flex h-6 w-6 shrink-0 justify-center rounded-md text-gray-600 enabled:hover:bg-gray-100 dark:text-neutral-400 dark:enabled:hover:bg-neutral-700 [&>svg]:h-4 [&>svg]:w-4"
                    disabled={folders === undefined}
                    icon="plus"
                    title={queryText.addFolder()}
                    onClick={(): void => setIsCreatingFolder(true)}
                  />
                )}
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-0.5">
              {folders !== undefined && (
                <QueryFolderTree
                  darkMode={darkMode}
                  folders={folderTree}
                  selectedFolderId={selectedFolderId}
                  onShare={
                    section === 'personal' && !isReadOnly
                      ? handleFolderSharing
                      : undefined
                  }
                  shareDisabled={
                    sharingPermissions === undefined ||
                    (sharingPermissions.groups.length === 0 &&
                      Object.values(sharingPermissions.scopes).every(
                        (scopes) => scopes.length === 0
                      ))
                  }
                  onSelect={(folderId): void => {
                    currentPage[1](0);
                    setSelectedFolderId(folderId);
                    setShowFavorites(false);
                    setShowArchive(false);
                  }}
                />
              )}
            </div>
          </section>
          <hr className="my-1 w-full border-gray-200 dark:border-neutral-700" />
          <section className="flex shrink-0 flex-col gap-0.5">
            <h2 className="text-sm font-semibold">
              <Button.LikeLink
                aria-current={showFavorites ? 'page' : undefined}
                className={`${queryNavigationItemClassName} ${
                  showFavorites
                    ? selectedQueryNavigationClassName
                    : queryNavigationHoverClassName
                }`}
                onClick={(): void => {
                  currentPage[1](0);
                  setSelectedFolderId(null);
                  setShowFavorites(true);
                  setShowArchive(false);
                  setIsCreatingFolder(false);
                  setMovingQuery(undefined);
                }}
              >
                {icons.star}
                <span
                  className="min-w-0 truncate"
                  title={queryText.favorites()}
                >
                  {queryText.favorites()}
                </span>
              </Button.LikeLink>
            </h2>
            <h2 className="text-sm font-semibold">
              <Button.LikeLink
                aria-current={showArchive ? 'page' : undefined}
                className={`${queryNavigationItemClassName} ${
                  showArchive
                    ? selectedQueryNavigationClassName
                    : queryNavigationHoverClassName
                }`}
                onClick={(): void => {
                  currentPage[1](0);
                  setSelectedFolderId(null);
                  setShowArchive(true);
                  setShowFavorites(false);
                  setIsCreatingFolder(false);
                  setMovingQuery(undefined);
                }}
              >
                {icons.archive}
                <span className="min-w-0 truncate" title={queryText.archive()}>
                  {queryText.archive()}
                </span>
              </Button.LikeLink>
            </h2>
          </section>
        </nav>
        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden pl-3 max-sm:pl-0">
          {selectedFolder !== undefined && (
            <div className="flex items-center gap-2 px-2 pb-1.5 text-sm font-semibold">
              <FolderNameIcon darkMode={darkMode} folder={selectedFolder} />
              <h2 className="min-w-0 truncate" title={selectedFolder.name}>
                {selectedFolder.name}
              </h2>
              {(!selectedFolder.isReceived || userInformation.isadmin) && (
                <Button.Icon
                  aria-label={queryText.editFolder()}
                  className="flex h-6 w-6 shrink-0 justify-center text-gray-600 enabled:hover:bg-gray-100 dark:text-neutral-400 dark:enabled:hover:bg-neutral-700 [&>svg]:h-4 [&>svg]:w-4"
                  disabled={isReadOnly}
                  icon="pencil"
                  title={queryText.editFolder()}
                  onClick={(): void => setEditingFolder(selectedFolder)}
                />
              )}
              {canTransferFolderOwnership &&
                !isReadOnly &&
                selectedFolder.isReceived &&
                !userInformation.isadmin && (
                  <Button.LikeLink
                    onClick={(): void => setTransferringFolder(selectedFolder)}
                  >
                    {queryText.transferFolderOwnership()}
                  </Button.LikeLink>
                )}
              {selectedFolderSharing !== undefined && (
                <>
                  <span
                    aria-hidden
                    className="shrink-0 rounded bg-gray-100 px-1 text-xs font-normal text-gray-700 dark:bg-neutral-700 dark:text-gray-200"
                    title={sharingTitle(selectedFolderSharing)}
                  >
                    {sharingBadge(selectedFolderSharing)}
                  </span>
                  <span className="sr-only">
                    {sharingTitle(selectedFolderSharing)}
                  </span>
                </>
              )}
            </div>
          )}
          <ResourceListTable
            actionsClassName="w-[6.5rem]"
            columns={queryColumns}
            empty={data?.records.length === 0}
            footer={paginator(totalCount, {
              hideSinglePageNavigation: true,
              capUnlimited: true,
            })}
            loading={data === undefined}
            search={{
              label: commonText.searchFor({ resource: queryText.queries() }),
              value: search,
              onChange: (value): void => {
                setSearch(value);
                currentPage[1](0);
              },
            }}
            sortConfig={sortConfig}
            tableClassName="sm:min-w-[28rem]"
            onSort={handleSort}
          >
            {data?.records.map((query) => (
              <QueryList
                darkMode={darkMode}
                folder={
                  section === 'personal' &&
                  selectedFolderId === null &&
                  !showFavorites &&
                  !showArchive
                    ? foldersById.get(queryFolders[`personal:${query.id}`])
                    : undefined
                }
                getQuerySelectCallback={getQuerySelectCallback}
                isReadOnly={
                  isReadOnly ||
                  idFromUrl(query.specifyUser) !== userInformation.id
                }
                canClone={
                  !showArchive &&
                  (showFavorites || section === 'shared') &&
                  idFromUrl(query.specifyUser) !== userInformation.id &&
                  !isReadOnly &&
                  hasToolPermission('queryBuilder', 'create')
                }
                key={query.id}
                query={query}
                isShared={sharedOwnedIds?.includes(query.id) === true}
                isSharedWithPeople={
                  folders !== undefined &&
                  sharedOwnedIds?.includes(query.id) === true &&
                  sharingAncestor(
                    folders,
                    queryFolders[`personal:${query.id}`] ?? null
                  ) === undefined
                }
                onSharingChange={(): void => {
                  setSharingRefreshToken((token) => token + 1);
                  if (section === 'shared')
                    setRefreshToken((token) => token + 1);
                }}
                cloneState={cloneStates[query.id] ?? defaultCloneState}
                onCloneStateChange={(state): void =>
                  setCloneStates((states) => ({
                    ...states,
                    [query.id]: {
                      ...(states[query.id] ?? defaultCloneState),
                      ...state,
                    },
                  }))
                }
                onMoveToFolder={
                  showArchive ||
                  showFavorites ||
                  isReadOnly ||
                  idFromUrl(query.specifyUser) !== userInformation.id ||
                  (section === 'personal' && sharedOwnedIds === undefined) ||
                  foldersLoading ||
                  folders === undefined
                    ? undefined
                    : (): void => {
                        setMoveSourceId(undefined);
                        setReviewedRecipientIds(undefined);
                        setMoveSharingConflict(false);
                        setMovingQuery(query);
                      }
                }
                isFavorite={isFavorite(query.id)}
                favoritePending={favoritePendingIds.includes(query.id)}
                onFavorite={
                  showArchive ||
                  isReadOnly ||
                  favoriteIds === undefined ||
                  archivePendingIds.includes(query.id)
                    ? undefined
                    : (): void => handleFavoriteQuery(query.id)
                }
                archivePending={
                  archivePendingIds.includes(query.id) ||
                  favoritePendingIds.includes(query.id)
                }
                onArchive={
                  isReadOnly ||
                  (!showArchive &&
                    (sharedOwnedIds === undefined ||
                      sharedOwnedIds.includes(query.id))) ||
                  (!showArchive && (showFavorites || section !== 'personal')) ||
                  idFromUrl(query.specifyUser) !== userInformation.id
                    ? undefined
                    : (): void =>
                        handleArchiveAction(
                          query.id,
                          showArchive ? 'restore' : 'archive'
                        )
                }
                isArchived={showArchive}
              />
            ))}
          </ResourceListTable>
        </div>
      </ResizableQueryList>
    ),
    dialog: (children) => (
      <Dialog
        buttons={
          <>
            <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            {(hasToolPermission('queryBuilder', 'create') ||
              hasPermission('/querybuilder/query', 'execute')) && (
              <Link.Info href={newQueryUrl}>{commonText.new()}</Link.Info>
            )}
          </>
        }
        className={{
          buttonContainer:
            'justify-end border-t border-gray-200 pt-2 dark:border-neutral-700',
          container: `${dialogClassNames.normalContainer}
            h-[min(42rem,90dvh)] w-[min(55rem,90vw)]`,
        }}
        header={
          totalCount === undefined
            ? queryText.queries()
            : commonText.countLine({
                resource: queryText.queries(),
                count: totalCount,
              })
        }
        icon={icons.documentSearch}
        specialMode="opaque"
        onClose={handleClose}
      >
        {children}
      </Dialog>
    ),
  });
  return (
    <>
      {content}
      {(isCreatingFolder || editingFolder !== undefined) &&
        folders !== undefined && (
          <CreateQueryFolderDialog
            sharingPermissions={sharingPermissions}
            folders={folderOptions}
            folder={
              folders.find(({ id }) => id === editingFolder?.id) ??
              editingFolder
            }
            overwriteConflict={folderOverwriteRevision !== undefined}
            conflictCount={folderConflictCount}
            pending={
              folderSavePending || (folderConflictCount > 0 && foldersLoading)
            }
            reloadError={folderReloadError}
            onClose={(): void => {
              setFolderConflictCount(0);
              setFolderOverwriteRevision(undefined);
              setIsCreatingFolder(false);
              setEditingFolder(undefined);
            }}
            onSave={handleSaveFolder}
            onRetryReload={retryFolderReload}
            onTransferOwnership={
              canTransferFolderOwnership &&
              !isReadOnly &&
              editingFolder !== undefined &&
              (editingFolder.section === 'personal' || editingFolder.isReceived)
                ? (): void => setTransferringFolder(editingFolder)
                : undefined
            }
          />
        )}
      {transferringFolder !== undefined && (
        <TransferQueryFolderDialog
          folder={transferringFolder}
          onClose={(): void => setTransferringFolder(undefined)}
          onTransferred={(): void => {
            setTransferringFolder(undefined);
            setEditingFolder(undefined);
            setSelectedFolderId(null);
            setFolderRefreshToken((token) => token + 1);
            setRefreshToken((token) => token + 1);
          }}
        />
      )}
      {movingQuery !== undefined && (
        <MoveQueryToFolderDialog
          sharingPermissions={sharingPermissions}
          key={moveConflictRevision}
          folders={
            movingSection === section
              ? folderOptions
              : flattenQueryFolders(
                  organizeQueryFolders(
                    (folders ?? []).filter(
                      ({ section, isReceived }) =>
                        section === movingSection && !isReceived
                    )
                  )
                )
          }
          queryName={movingQuery.name}
          sharing={
            movingSection === 'personal'
              ? (onDirtyChange) => (
                  <QuerySharingActions
                    onDirtyChange={onDirtyChange}
                    onRecipientsChange={setReviewedRecipientIds}
                    queryId={movingQuery.id}
                    onVersionChange={(): void =>
                      setSharingRefreshToken((token) => token + 1)
                    }
                  />
                )
              : undefined
          }
          pending={
            movePending ||
            (moveSource === undefined &&
              sharedOwnedIds?.includes(movingQuery.id) === true &&
              reviewedRecipientIds === undefined) ||
            sharedOwnedIds === undefined ||
            folders === undefined ||
            foldersLoading
          }
          submitting={movePending}
          sharingConflict={moveSharingConflict}
          overwriteRequested={(reviewedRecipientIds?.length ?? 0) > 0}
          isShared={sharedOwnedIds?.includes(movingQuery.id) === true}
          isPersonal={movingSection === 'personal'}
          currentFolder={
            movingFolderId === null
              ? undefined
              : foldersById.get(movingFolderId)
          }
          currentSharingFolder={moveSource}
          onClose={(): void => setMovingQuery(undefined)}
          onMove={handleMoveQuery}
        />
      )}
      {sharingFolder !== undefined && (
        <ShareQueryFolderDialog
          sharingPermissions={sharingPermissions}
          key={`${sharingFolder.folder.id}-${sharingFolder.conflictCount}`}
          folder={sharingFolder.folder}
          pending={folderSharingPending}
          warning={sharingFolder.overwriteRevision !== null}
          conflict={sharingFolder.conflictCount > 0}
          onClose={(): void => setSharingFolder(undefined)}
          onRevoke={(): void => saveFolderSharing()}
          onShare={saveFolderSharing}
        />
      )}
    </>
  );
}

export function NewQuery(): JSX.Element {
  const { onClose: handleClose } = useOutletContext<QueryListContextType>();
  return <QueryTablesWrapper onClick={undefined} onClose={handleClose} />;
}
