import React from 'react';

import { usePaginatedCollection } from '../../hooks/usePaginatedCollection';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import { raise } from '../Errors/Crash';
import type { QueryResultRow } from './Results';
import type { SelectedQuery } from './selection';
import { isSelectionEmpty, queryIdField, selectionPayload } from './selection';

const fetchSize = 40;

function getLoadedRowCounts(
  results: RA<QueryResultRow | undefined> | undefined
): {
  readonly counts: ReadonlyMap<number, number>;
  readonly loadedRows: number;
} {
  const counts = new Map<number, number>();
  let loadedRows = 0;
  results?.forEach((row) => {
    if (row === undefined) return;
    loadedRows += 1;
    const id = row[queryIdField];
    if (typeof id === 'number') counts.set(id, (counts.get(id) ?? 0) + 1);
  });
  return { counts, loadedRows };
}

function forEachChangedId(
  previous: ReadonlySet<number>,
  current: ReadonlySet<number>,
  callback: (id: number, direction: -1 | 1) => void
): void {
  current.forEach((id) => {
    if (!previous.has(id)) callback(id, 1);
  });
  previous.forEach((id) => {
    if (!current.has(id)) callback(id, -1);
  });
}

export async function fetchSelectedQuery(
  { query, selection }: SelectedQuery,
  offset = 0,
  limit = fetchSize
): Promise<{ readonly results: RA<QueryResultRow> }> {
  const { data } = await ajax<{ readonly results: RA<QueryResultRow> }>(
    '/stored_query/ephemeral/',
    {
      method: 'POST',
      errorMode: 'dismissible',
      headers: { Accept: 'application/json' },
      body: keysToLowerCase({
        ...query,
        selection: selectionPayload(selection),
        countOnly: false,
        limit,
        offset,
      }),
    }
  );
  return data;
}

export async function fetchSelectedQueryCount({
  query,
  selection,
}: SelectedQuery): Promise<number> {
  const { data } = await ajax<{ readonly count: number }>(
    '/stored_query/ephemeral/',
    {
      method: 'POST',
      errorMode: 'dismissible',
      headers: { Accept: 'application/json' },
      body: keysToLowerCase({
        ...query,
        selection: selectionPayload(selection),
        countOnly: true,
      }),
    }
  );
  return data.count;
}

export function useSelectedQueryCount(
  selectedQuery: SelectedQuery | undefined,
  totalCount: number | undefined,
  results: RA<QueryResultRow | undefined> | undefined,
  refreshToken?: number
) {
  const [serverCount, setServerCount] = React.useState<{
    readonly query: SelectedQuery;
    readonly count: number;
    readonly refreshToken: number;
    readonly changedCounts: ReadonlyMap<number, number>;
  }>();
  const countChangesRef = React.useRef<{
    readonly ids: ReadonlySet<number>;
    readonly changedCounts: Map<number, number>;
  }>();
  const previousCountsRef = React.useRef<ReadonlyMap<number, number>>();
  const previousRefreshToken = React.useRef(refreshToken);
  const selectedQueryRef = React.useRef(selectedQuery);
  selectedQueryRef.current = selectedQuery;
  const selectionIds = selectedQuery?.selection.ids;
  const hasSelectionIds = (selectionIds?.size ?? 0) > 0;
  const { counts, loadedRows } = React.useMemo(
    () => getLoadedRowCounts(hasSelectionIds ? results : undefined),
    [hasSelectionIds, results]
  );

  React.useEffect(() => {
    setServerCount(undefined);
    countChangesRef.current = undefined;
    if (
      refreshToken === undefined ||
      refreshToken === previousRefreshToken.current
    )
      return;
    previousRefreshToken.current = refreshToken;
    const currentSelectedQuery = selectedQueryRef.current;
    if (!hasSelectionIds || currentSelectedQuery === undefined) return;
    const changedCounts = new Map<number, number>();
    countChangesRef.current = {
      ids: currentSelectedQuery.selection.ids,
      changedCounts,
    };
    let current = true;
    fetchSelectedQueryCount(currentSelectedQuery)
      .then((count) => {
        const latest = selectedQueryRef.current;
        if (
          current &&
          latest !== undefined &&
          latest.query === currentSelectedQuery.query &&
          latest.selection.mode === currentSelectedQuery.selection.mode &&
          latest.selection.ids.size > 0
        )
          setServerCount({
            query: currentSelectedQuery,
            count,
            refreshToken,
            changedCounts,
          });
      })
      .catch((error) => {
        if (current) raise(error);
      });
    return (): void => {
      current = false;
    };
  }, [
    refreshToken,
    selectedQuery?.query,
    selectedQuery?.selection.mode,
    hasSelectionIds,
  ]);

  React.useEffect(() => {
    const changes = countChangesRef.current;
    if (changes !== undefined && selectionIds !== undefined) {
      const { ids, changedCounts } = changes;
      changedCounts.forEach((_, id) => {
        if (ids.has(id) === selectionIds.has(id)) changedCounts.delete(id);
      });
      // A later page replacement can hide rows already counted for a toggle.
      forEachChangedId(ids, selectionIds, (id) => {
        const count = counts.get(id) ?? previousCountsRef.current?.get(id);
        if (count !== undefined && count > (changedCounts.get(id) ?? 0))
          changedCounts.set(id, count);
      });
    }
    previousCountsRef.current = counts;
  }, [counts, refreshToken, selectionIds]);

  if (selectedQuery === undefined)
    return { count: undefined, exactCount: undefined };
  const { mode, ids } = selectedQuery.selection;
  if (ids.size === 0) {
    const count = mode === 'include' ? 0 : totalCount;
    return { count, exactCount: count };
  }
  let selectedRows = 0;
  let missingIds = 0;
  ids.forEach((id) => {
    const count = counts.get(id);
    if (count === undefined) missingIds += 1;
    else selectedRows += count;
  });
  const exactCount =
    totalCount === loadedRows
      ? mode === 'include'
        ? selectedRows
        : totalCount - selectedRows
      : undefined;
  if (
    serverCount !== undefined &&
    serverCount.refreshToken === refreshToken &&
    serverCount.query.query === selectedQuery.query &&
    serverCount.query.selection.mode === mode
  ) {
    let change = 0;
    let sameIds = true;
    forEachChangedId(serverCount.query.selection.ids, ids, (id, direction) => {
      sameIds = false;
      const count = Math.max(
        serverCount.changedCounts.get(id) ?? 0,
        counts.get(id) ?? previousCountsRef.current?.get(id) ?? 0
      );
      change += direction * count;
    });
    return {
      count: Math.max(
        0,
        serverCount.count + (mode === 'include' ? change : -change)
      ),
      exactCount: exactCount ?? (sameIds ? serverCount.count : undefined),
    };
  }
  if (mode === 'include')
    return {
      count:
        totalCount === 0
          ? 0
          : selectedRows +
            Math.min(
              missingIds,
              Math.max(0, (totalCount ?? Number.POSITIVE_INFINITY) - loadedRows)
            ),
      exactCount,
    };
  return {
    count:
      totalCount === undefined || results === undefined
        ? undefined
        : Math.max(0, totalCount - selectedRows),
    exactCount,
  };
}

async function fetchSelectedPage(
  query: SelectedQuery,
  offset: number,
  lookAhead: boolean
) {
  const { results } = await fetchSelectedQuery(
    query,
    offset,
    lookAhead ? fetchSize + 1 : fetchSize
  );
  return {
    results: lookAhead ? results.slice(0, fetchSize) : results,
    end: offset + results.length,
    hasMore: results.length > fetchSize,
  };
}

export function useSelectedQueryResults(
  selectedQuery: SelectedQuery | undefined,
  active: boolean,
  totalCount: number | undefined,
  lookAhead = false
) {
  const [initial, setInitial] = React.useState<{
    readonly query: SelectedQuery;
    readonly results: RA<QueryResultRow>;
    readonly end: number;
    readonly hasMore: boolean;
    readonly ignoreEstimate?: boolean;
  }>();
  const page = initial?.query === selectedQuery ? initial : undefined;
  const initialRows = page?.results;
  React.useEffect(() => {
    if (selectedQuery === undefined || !active) return;
    let current = true;
    if (isSelectionEmpty(selectedQuery.selection)) {
      setInitial({ query: selectedQuery, results: [], end: 0, hasMore: false });
      return;
    }
    fetchSelectedPage(selectedQuery, 0, lookAhead)
      .then((page) => {
        if (current) setInitial({ query: selectedQuery, ...page });
      })
      .catch((error) => {
        if (current) raise(error);
      });
    return (): void => {
      current = false;
    };
  }, [selectedQuery, active, lookAhead]);
  const fetchMore = React.useCallback(
    async (offset: number) => {
      if (selectedQuery === undefined) return [];
      const { results, end, hasMore } = await fetchSelectedPage(
        selectedQuery,
        offset,
        lookAhead
      );
      if (lookAhead)
        setInitial((previous) => {
          if (
            previous?.query !== selectedQuery ||
            previous.results !== initialRows ||
            !previous.hasMore
          )
            return previous;
          // An empty jump does not reveal where the last row is.
          if (results.length === 0 && offset > previous.end)
            return { ...previous, ignoreEstimate: true };
          return {
            ...previous,
            end: hasMore ? Math.max(previous.end, end) : end,
            hasMore,
          };
        });
      return results;
    },
    [selectedQuery, initialRows, lookAhead]
  );
  const exactCount = page?.hasMore === false ? page.end : undefined;
  const estimate = page?.ignoreEstimate ? undefined : totalCount;
  // Keep jumps within the estimate, but let fetched pages extend it.
  const estimatedLimit =
    (estimate ?? 0) > (page?.end ?? 0) ? estimate : undefined;
  const pagination = usePaginatedCollection({
    initialRecords: initialRows,
    totalCount: lookAhead ? (exactCount ?? estimatedLimit) : totalCount,
    fetchSize,
    fetchMore: selectedQuery === undefined || !active ? undefined : fetchMore,
  });
  const navigationCount =
    lookAhead && page !== undefined
      ? (exactCount ?? Math.max(page.end, estimate ?? 0))
      : totalCount;
  return { ...pagination, navigationCount, exactCount };
}
