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

function countSelectedRows(
  results: RA<QueryResultRow | undefined> | undefined,
  ids: ReadonlySet<number>,
  estimateUpTo = 0
): number {
  const unloadedIds = estimateUpTo > 0 ? new Set(ids) : undefined;
  let loadedRows = 0;
  const selectedRows =
    results?.reduce((count, row) => {
      if (row === undefined) return count;
      ++loadedRows;
      const id = row[queryIdField];
      if (typeof id !== 'number' || !ids.has(id)) return count;
      unloadedIds?.delete(id);
      return count + 1;
    }, 0) ?? 0;
  return (
    selectedRows +
    Math.min(unloadedIds?.size ?? 0, Math.max(0, estimateUpTo - loadedRows))
  );
}

export async function fetchSelectedQuery(
  { query, selection }: SelectedQuery,
  offset = 0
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
        limit: fetchSize,
        offset,
      }),
    }
  );
  return data;
}

async function fetchSelectedQueryCount({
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
): number | undefined {
  const [serverCount, setServerCount] = React.useState<{
    readonly query: SelectedQuery;
    readonly count: number;
  }>();
  const previousRefreshToken = React.useRef(refreshToken);
  const selectedQueryRef = React.useRef(selectedQuery);
  selectedQueryRef.current = selectedQuery;

  React.useEffect(() => {
    if (
      refreshToken === undefined ||
      refreshToken === previousRefreshToken.current
    ) {
      setServerCount(undefined);
      return;
    }
    previousRefreshToken.current = refreshToken;
    setServerCount(undefined);
    const currentSelectedQuery = selectedQueryRef.current;
    if (
      currentSelectedQuery === undefined ||
      isSelectionEmpty(currentSelectedQuery.selection)
    )
      return;
    let current = true;
    fetchSelectedQueryCount(currentSelectedQuery)
      .then((count) => {
        const latest = selectedQueryRef.current;
        if (
          current &&
          latest !== undefined &&
          latest.query === currentSelectedQuery.query &&
          latest.selection.mode === currentSelectedQuery.selection.mode &&
          !isSelectionEmpty(latest.selection)
        )
          setServerCount({ query: currentSelectedQuery, count });
      })
      .catch((error) => {
        if (current) raise(error);
      });
    return (): void => {
      current = false;
    };
  }, [refreshToken, selectedQuery?.query, selectedQuery?.selection.mode]);

  React.useEffect(() => {
    if (
      selectedQuery === undefined ||
      isSelectionEmpty(selectedQuery.selection)
    )
      setServerCount(undefined);
  }, [selectedQuery]);

  if (selectedQuery === undefined) return undefined;
  const { mode, ids } = selectedQuery.selection;
  if (isSelectionEmpty(selectedQuery.selection)) return 0;
  if (mode === 'exclude' && ids.size === 0) return totalCount;
  if (
    serverCount !== undefined &&
    serverCount.query.query === selectedQuery.query &&
    serverCount.query.selection.mode === mode
  ) {
    const selectedRows = countSelectedRows(results, ids);
    const refreshedRows = countSelectedRows(
      results,
      serverCount.query.selection.ids
    );
    // Keep the refreshed off-page rows and apply local loaded-row changes.
    return Math.max(
      0,
      mode === 'include'
        ? serverCount.count + selectedRows - refreshedRows
        : serverCount.count - selectedRows + refreshedRows
    );
  }
  if (mode === 'include')
    return totalCount === 0
      ? 0
      : countSelectedRows(results, ids, totalCount ?? Infinity);
  return totalCount === undefined || results === undefined
    ? undefined
    : Math.max(0, totalCount - countSelectedRows(results, ids));
}

export function useSelectedQueryResults(
  selectedQuery: SelectedQuery | undefined,
  active: boolean,
  totalCount: number | undefined
) {
  const [initial, setInitial] = React.useState<{
    readonly query: SelectedQuery;
    readonly results: RA<QueryResultRow>;
  }>();
  React.useEffect(() => {
    if (selectedQuery === undefined || !active) return;
    let current = true;
    if (isSelectionEmpty(selectedQuery.selection)) {
      setInitial({ query: selectedQuery, results: [] });
      return;
    }
    fetchSelectedQuery(selectedQuery)
      .then(({ results }) => {
        if (current) setInitial({ query: selectedQuery, results });
      })
      .catch((error) => {
        if (current) raise(error);
      });
    return (): void => {
      current = false;
    };
  }, [selectedQuery, active]);
  const fetchMore = React.useCallback(
    async (offset: number) =>
      selectedQuery === undefined
        ? []
        : fetchSelectedQuery(selectedQuery, offset).then(
            ({ results }) => results
          ),
    [selectedQuery]
  );
  return usePaginatedCollection({
    initialRecords:
      initial?.query === selectedQuery ? initial?.results : undefined,
    totalCount,
    fetchSize,
    fetchMore: selectedQuery === undefined || !active ? undefined : fetchMore,
  });
}
