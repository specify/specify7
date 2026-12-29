import React from 'react';
import { GetOrSet, R, RA } from '../utils/types';
import { useTriggerState } from './useTriggerState';
import { removeKey, SET } from '../utils/utils';
import { DEFAULT_FETCH_LIMIT } from '../components/DataModel/collection';
import { raise, softFail } from '../components/Errors/Crash';

// REFACTOR: clean this up. See the changes in
// 3c6eea450a0d64acde19574d66f0bdd5ed4731c1 for an exmaple
export function usePaginatedCollection<COLLECTION_TYPE>({
  initialRecords,
  totalCount: initialTotalCount,
  fetchSize = DEFAULT_FETCH_LIMIT,
  fetchMore: rawHandleFetchMore,
}: {
  readonly initialRecords?: RA<COLLECTION_TYPE>;
  readonly totalCount?: number;
  readonly fetchSize?: number;
  readonly fetchMore:
    | ((offset: number) => Promise<RA<COLLECTION_TYPE>>)
    | undefined;
}) {
  /*
   * Warning:
   * "results" can be a sparse array. Using sparse array to allow
   * efficiently retrieving the last query result in a query that returns
   * hundreds of thousands of results.
   */
  const [cachedResults, setResults] = useTriggerState<
    RA<COLLECTION_TYPE | undefined> | undefined
  >(initialRecords);
  const previousInitialRecords = React.useRef(initialRecords);
  const recordsChanged = previousInitialRecords.current !== initialRecords;
  const results = recordsChanged ? initialRecords : cachedResults;
  const resultsRef = React.useRef(results);

  const handleSetResults: GetOrSet<
    RA<COLLECTION_TYPE | undefined> | undefined
  >[typeof SET] = React.useCallback(
    (results) => {
      const resolved =
        typeof results === 'function' ? results(resultsRef.current) : results;
      setResults(resolved);
      resultsRef.current = resolved;
    },
    [setResults]
  );

  // Queue for fetching
  const fetchersRef = React.useRef<R<Promise<RA<COLLECTION_TYPE> | undefined>>>(
    {}
  );
  const collectionGeneration = React.useRef(0);
  // Replacing rows can shift every page offset. Discard pending requests
  // so callers can fetch the same offsets again against the new results.
  const replaceResults = React.useCallback<typeof handleSetResults>(
    (rows) => {
      collectionGeneration.current++;
      fetchersRef.current = {};
      handleSetResults(rows);
    },
    [handleSetResults]
  );

  const [cachedTotalCount, setTotalCount] = useTriggerState<number | undefined>(
    initialTotalCount
  );
  const totalCount = recordsChanged ? initialTotalCount : cachedTotalCount;
  React.useLayoutEffect(() => {
    if (previousInitialRecords.current === initialRecords) {
      setTotalCount(initialTotalCount);
      return;
    }
    previousInitialRecords.current = initialRecords;
    replaceResults(initialRecords);
    setTotalCount(initialTotalCount);
  }, [initialRecords, initialTotalCount, replaceResults, setTotalCount]);

  const canFetchMore =
    !Array.isArray(results) ||
    totalCount === undefined ||
    results.length < totalCount ||
    results.includes(undefined);

  const internalFetchMore = React.useCallback(
    async (index: number = 0): Promise<RA<COLLECTION_TYPE> | undefined> => {
      const currentResults = resultsRef.current ?? [];
      if (rawHandleFetchMore == undefined) return undefined;
      const generation = collectionGeneration.current;
      // Prevent concurrent fetching in different places
      fetchersRef.current[index] ??= rawHandleFetchMore(index)
        .then(async (newResults) => {
          if (
            process.env.NODE_ENV === 'development' &&
            newResults.length > fetchSize
          )
            softFail(
              new Error(
                `Returned ${newResults.length} results, when expected at most ${fetchSize}`
              )
            );

          if (generation !== collectionGeneration.current) return undefined;

          // Results might have changed while fetching
          const newCurrentResults = resultsRef.current ?? currentResults;

          // Not using Array.from() so as not to expand the sparse array
          const combinedResults = newCurrentResults.slice();
          /*
           * This extends the sparse array to fit new results. Without this,
           * splice won't place the results in the correct place.
           */
          combinedResults[index] ??= undefined;
          combinedResults.splice(index, newResults.length, ...newResults);

          handleSetResults(combinedResults);

          fetchersRef.current = removeKey(
            fetchersRef.current,
            index.toString()
          );

          if (typeof index === 'number' && index >= combinedResults.length)
            return handleFetchMore(index);
          return newResults;
        })
        .catch((error) => {
          if (generation === collectionGeneration.current)
            fetchersRef.current = removeKey(
              fetchersRef.current,
              index.toString()
            );
          raise(error);
          return undefined;
        });
      return fetchersRef.current[index];
    },
    [totalCount, setResults, rawHandleFetchMore]
  );

  const handleFetchMore = React.useCallback(
    async (index?: number): Promise<RA<COLLECTION_TYPE> | undefined> => {
      const currentResults = resultsRef.current;
      const canFetch = Array.isArray(currentResults);

      if (!canFetch || rawHandleFetchMore === undefined) return undefined;

      const alreadyFetched =
        currentResults.length === totalCount &&
        !currentResults.includes(undefined);
      if (alreadyFetched) return undefined;

      const missingResultIndex = currentResults.findIndex(
        (result) => result === undefined
      );
      const naiveFetchIndex =
        index ??
        (missingResultIndex === -1
          ? currentResults.length
          : missingResultIndex);
      if (
        (totalCount !== undefined && naiveFetchIndex >= totalCount) ||
        currentResults[naiveFetchIndex] !== undefined
      )
        return undefined;

      const firstFetchIndex = Math.max(0, naiveFetchIndex - fetchSize + 1);
      const lastFetchIndex = Math.min(
        naiveFetchIndex,
        Math.max(0, (totalCount ?? currentResults.length) - fetchSize)
      );
      const fetchIndex =
        lastFetchIndex < firstFetchIndex
          ? naiveFetchIndex
          : Array.from(
              { length: lastFetchIndex - firstFetchIndex + 1 },
              (_, offset) => firstFetchIndex + offset
            ).reduce(
              (bestIndex, candidateIndex) =>
                Array.from(
                  { length: fetchSize },
                  (_, offset) => currentResults[candidateIndex + offset]
                ).filter((result) => result === undefined).length >
                Array.from(
                  { length: fetchSize },
                  (_, offset) => currentResults[bestIndex + offset]
                ).filter((result) => result === undefined).length
                  ? candidateIndex
                  : bestIndex,
              firstFetchIndex
            );

      return internalFetchMore(fetchIndex);
    },
    [rawHandleFetchMore, fetchSize, setResults, totalCount]
  );

  return {
    results: [results, replaceResults] as const,
    onFetchMore: handleFetchMore,
    totalCount: [totalCount, setTotalCount] as const,
    canFetchMore,
  };
}
