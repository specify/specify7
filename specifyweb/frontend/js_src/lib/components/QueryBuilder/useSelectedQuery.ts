import React from 'react';

import { usePaginatedCollection } from '../../hooks/usePaginatedCollection';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import { raise } from '../Errors/Crash';
import type { QueryResultRow } from './Results';
import type { SelectedQuery } from './selection';
import { isSelectionEmpty, selectionPayload } from './selection';

const fetchSize = 40;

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

export function useSelectedQueryCount(
  selectedQuery: SelectedQuery | undefined,
  totalCount: number | undefined
): number | undefined {
  if (selectedQuery === undefined) return undefined;
  const { mode, ids } = selectedQuery.selection;
  return mode === 'include'
    ? ids.size
    : totalCount === undefined
      ? undefined
      : Math.max(0, totalCount - ids.size);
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
