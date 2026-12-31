import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { useAsyncState, usePromise } from '../../hooks/useAsyncState';
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';
import { usePaginatedCollection } from '../../hooks/usePaginatedCollection';
import { commonText } from '../../localization/common';
import { interactionsText } from '../../localization/interactions';
import { queryText } from '../../localization/query';
import { f } from '../../utils/functools';
import { defined, filterArray, type GetSet, type RA } from '../../utils/types';
import { Container, H3 } from '../Atoms';
import { Button } from '../Atoms/Button';
import { ReadOnlyContext, RecordMergingContext } from '../Core/Contexts';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { serializeResource } from '../DataModel/serializers';
import { schema } from '../DataModel/schema';
import type { SpecifyTable } from '../DataModel/specifyTable';
import type { SpQuery, Tables } from '../DataModel/types';
import { fetchFormatters } from '../Formatters/formatters';
import { isTreeTable, treeRanksPromise } from '../InitialContext/treeRanks';
import { RecordMergingLink } from '../Merging';
import { loadingGif } from '../Molecules';
import { SortIndicator } from '../Molecules/Sorting';
import { TableIcon } from '../Molecules/TableIcon';
import {
  hasPermission,
  hasTablePermission,
  hasToolPermission,
} from '../Permissions/helpers';
import { fetchPickList } from '../PickLists/fetch';
import { userPreferences } from '../Preferences/userPreferences';
import { generateMappingPathPreview } from '../WbPlanView/mappingPreview';
import { mappingPathToString } from '../WbPlanView/mappingHelpers';
import { QueryBulkDelete, useBulkDeleteJob } from './BulkDelete';
import { recordSetFromQueryLoading } from './Components';
import { CreateRecordSet } from './CreateRecordSet';
import type { QueryFieldSpec } from './fieldSpec';
import type { QueryField } from './helpers';
import { parseQueryFields, queryFieldFormatType, sortTypes } from './helpers';
import { QueryResultsTable } from './ResultsTable';
import { QueryToMap } from './ToMap';
import { SplitView } from './SplitView';
import { raise, softFail } from '../Errors/Crash';
import type { ExecutedQuery, QuerySelection, SelectedQuery } from './selection';
import {
  emptySelection,
  allSelection,
  isSelected,
  isSelectionEmpty,
  maxSelectionIds,
  queryIdField,
  selectRecords,
} from './selection';
import { useSelectedQueryCount } from './useSelectedQuery';
import { SelectedQueryForms } from './SelectedQueryForms';

export type QueryResultRow = RA<number | string | null>;

type QueryDelete = {
  readonly executedQuery: ExecutedQuery;
  readonly wholeQuery: boolean;
  readonly ids: ReadonlySet<number>;
};

function useQueryDeleteJob(
  waitingForResults: boolean,
  onSuccess: (target: QueryDelete) => void
): ReturnType<typeof useBulkDeleteJob<QueryDelete>> {
  const [completed, setCompleted] = React.useState<QueryDelete>();
  const [pending, ...job] = useBulkDeleteJob<QueryDelete>(setCompleted);
  // Wait for both initial responses so neither can overwrite the refresh.
  React.useLayoutEffect(() => {
    if (completed === undefined || waitingForResults) return;
    setCompleted(undefined);
    onSuccess(completed);
  }, [completed, waitingForResults, onSuccess]);
  return [pending || completed !== undefined, ...job];
}

function retainVisibleSelection(
  { selectedRows, selection }: QueryResultsProps,
  page: RA<QueryResultRow>,
  count: number
): boolean {
  if (selection === undefined || selection[0].ids.size === 0) return true;
  const [selected, setSelection] = selection;
  const visible = new Set(page.flatMap(getResultRecordIds));
  const remaining = new Set(
    Array.from(selected.ids).filter((id) => visible.has(id))
  );
  if (remaining.size === selected.ids.size) return true;
  // An absent ID can still be on another page. Require a rerun before deleting again.
  if (page.length !== count) return false;
  setSelection({ ...selected, ids: remaining });
  selectedRows[1](
    new Set(Array.from(selectedRows[0]).filter((id) => visible.has(id)))
  );
  return true;
}

type ResultFormatDefinition = {
  readonly table: { readonly name: string } | undefined;
  readonly name: string;
  readonly isDefault: boolean;
};

export function getResultHeaderFormatSuffix(
  field: QueryField,
  visibleFields: RA<QueryField>,
  tableName: string,
  formatters:
    | {
        readonly formatters: RA<ResultFormatDefinition>;
        readonly aggregators: RA<ResultFormatDefinition>;
      }
    | undefined,
  baseTableName: keyof Tables = 'CollectionObject'
): string | undefined {
  const type = queryFieldFormatType(field.mappingPath, baseTableName);
  const formatName = field.filters.find(
    ({ type }) => type === 'any'
  )?.fieldFormat;
  if (type === undefined || !formatName || formatters === undefined)
    return undefined;
  const definitions =
    type === 'aggregator' ? formatters.aggregators : formatters.formatters;
  if (
    definitions.some(
      ({ table, name, isDefault }) =>
        table?.name === tableName && name === formatName && isDefault
    )
  )
    return undefined;
  const path = mappingPathToString(field.mappingPath);
  return visibleFields.filter(
    (other) => mappingPathToString(other.mappingPath) === path
  ).length > 1
    ? ` (${formatName})`
    : undefined;
}

/*
 * These values are somewhat arbitrary but are based on testing with real queries.
 * Column widths smaller than 120px tend to cause readability issues, and widths
 * larger than 600px are usually not helpful since users can just resize columns
 * manually if they want them wider.
 */

const minAutoSizedQueryResultColumnWidth = 120;
const minManualQueryResultColumnWidth = 60;
const maxQueryResultColumnWidth = 600;

const clampManualColumnWidth = (width: number): number =>
  Math.max(minManualQueryResultColumnWidth, Math.ceil(width));

const clampAutoSizedColumnWidth = (width: number): number =>
  Math.min(
    maxQueryResultColumnWidth,
    Math.max(minAutoSizedQueryResultColumnWidth, Math.ceil(width))
  );

export const hasBulkDeletePermission = (table: SpecifyTable): boolean =>
  hasPermission('/record/bulk_delete', 'delete') &&
  hasTablePermission(table.name, 'read') &&
  hasTablePermission(table.name, 'delete');

export type QueryResultsProps = {
  readonly table: SpecifyTable;
  readonly label?: LocalizedString;
  readonly queryResource: SpecifyResource<SpQuery> | undefined;
  /**
   * A hint for how many records a fetch can return at maximum. This is used to
   * optimize fetch performance when using "Browse in forms" and going
   * backwards in the list from the end.
   */
  readonly fetchSize: number;
  readonly fetchResults:
    | ((offset: number) => Promise<RA<QueryResultRow>>)
    | undefined;
  readonly fetchCount: (() => Promise<number>) | undefined;
  readonly totalCount: number | undefined;
  readonly fieldSpecs: RA<QueryFieldSpec>;
  readonly displayedFields: RA<QueryField>;
  readonly isExpressSearch?: boolean;
  readonly allFields: RA<QueryField>;
  // This is undefined when running query in countOnly mode
  readonly initialData: RA<QueryResultRow> | undefined;
  readonly targetDigest?: string;
  readonly sortConfig?: RA<QueryField['sortType']>;
  readonly onSelected?: (selected: RA<number>) => void;
  readonly onSortChange?: (
    fieldSpec: QueryFieldSpec,
    direction: 'ascending' | 'descending' | undefined
  ) => void;
  readonly onReRun: () => void;
  readonly createRecordSet: JSX.Element | undefined;
  readonly extraButtons: JSX.Element | undefined;
  readonly containerClassName?: string;
  readonly tableClassName?: string;
  readonly selectedRows: GetSet<ReadonlySet<number>>;
  readonly selection?: GetSet<QuerySelection>;
  readonly executedQuery?: ExecutedQuery;
  readonly isQueryStale?: boolean;
  readonly showSelectionControls?: boolean;
  readonly onResults?: (results: RA<QueryResultRow | undefined>) => void;
  readonly renderSplitPane?: (props: QueryResultsSplitPaneProps) => JSX.Element;
  readonly isSplit?: boolean;
  readonly splitHorizontal?: boolean;
  readonly splitPrimaryPaneMaxWidth?: string;
  readonly onDeleted?: (recordId: number) => void;
  readonly onMerged?: () => void;
  readonly scrollRef?: React.MutableRefObject<HTMLDivElement | null>;
  readonly restoreScrollTopRef?: React.MutableRefObject<number | undefined>;
  readonly refreshToken?: number;
  readonly resultsRef?: React.MutableRefObject<
    RA<QueryResultRow | undefined> | undefined
  >;
  readonly isLoading?: boolean;
};

export type QueryResultsSplitPaneProps = {
  readonly results: RA<QueryResultRow | undefined>;
  readonly selectedRows: ReadonlySet<number>;
  readonly totalCount: number | undefined;
  readonly selectedQuery?: SelectedQuery;
  readonly selectedCount?: number;
  readonly onFetchMore:
    | ((index?: number) => Promise<RA<QueryResultRow | undefined> | undefined>)
    | undefined;
  readonly onDelete: (id: number) => void;
};

export function QueryResults(props: QueryResultsProps): JSX.Element {
  const {
    table,
    label = commonText.results(),
    queryResource,
    fetchCount,
    fetchResults,
    fieldSpecs,
    allFields,
    initialData,
    targetDigest,
    sortConfig,
    onSelected: handleSelected,
    onSortChange: handleSortChange,
    onReRun: handleReRun,
    onMerged: handleMerged,
    createRecordSet,
    extraButtons,
    containerClassName = '',
    tableClassName = '',
    selectedRows: [selectedRows, setSelectedRows],
    onResults: handleResults,
    renderSplitPane,
    isSplit,
    splitHorizontal,
    splitPrimaryPaneMaxWidth,
    onDeleted: handleDeleted,
    scrollRef,
    restoreScrollTopRef,
    refreshToken,
    resultsRef,
    displayedFields,
    isExpressSearch = false,
    isLoading = false,
  } = props;
  const explicitSelection = props.selection?.[0];
  const setExplicitSelection = props.selection?.[1];
  const supportsSelection =
    props.executedQuery !== undefined &&
    !props.executedQuery.selectDistinct &&
    !props.executedQuery.smushed &&
    !props.executedQuery.countOnly;
  const selectedQuery = React.useMemo(
    () =>
      supportsSelection &&
      props.executedQuery !== undefined &&
      explicitSelection !== undefined
        ? { query: props.executedQuery, selection: explicitSelection }
        : undefined,
    [supportsSelection, props.executedQuery, explicitSelection, refreshToken]
  );

  const {
    results: [results, setResults],
    onFetchMore: handleFetchMore,
    totalCount: [totalCount, setTotalCount],
    canFetchMore,
  } = usePaginatedCollection({
    initialRecords: initialData,
    fetchMore: fetchResults,
    fetchSize: props.fetchSize,
    totalCount: props.totalCount,
  });
  const [appliedRefresh, setAppliedRefresh] = React.useState(() => ({
    executedQuery: props.executedQuery,
    initialData,
    token: refreshToken,
  }));
  const isRefreshPending =
    appliedRefresh.executedQuery === props.executedQuery &&
    appliedRefresh.initialData === initialData &&
    appliedRefresh.token !== refreshToken;
  const markRefreshApplied = React.useCallback(() => {
    setAppliedRefresh({
      executedQuery: props.executedQuery,
      initialData,
      token: refreshToken,
    });
  }, [props.executedQuery, initialData, refreshToken]);
  const { count: selectedCount, exactCount: exactSelectedCount } =
    useSelectedQueryCount(selectedQuery, totalCount, results);
  /*
   * Bulk actions treat an empty selection as if all results were selected so
   * that they are available immediately after running a query. Fall back to
   * the plain results-based code paths in that case, as they reuse already
   * loaded rows and have no selection size limits.
   */
  const hasExplicitSelection =
    selectedQuery !== undefined && !isSelectionEmpty(selectedQuery.selection);
  const effectiveSelectedQuery = hasExplicitSelection
    ? selectedQuery
    : undefined;
  const effectiveSelectedCount = hasExplicitSelection
    ? selectedCount
    : undefined;
  const currentResultsRef = React.useRef(results);
  currentResultsRef.current = results;
  const executedQueryRef = React.useRef(props.executedQuery);
  executedQueryRef.current = props.executedQuery;
  const [staleQuery, setStaleQuery] = React.useState<ExecutedQuery>();
  const [recountingQuery, setRecountingQuery] = React.useState<ExecutedQuery>();
  const previousRefreshToken = React.useRef(refreshToken);
  // Form saves and deletions replace the same rows and count. Only the
  // most recent refresh may apply either response.
  const refreshGenerationRef = React.useRef(0);

  React.useLayoutEffect(() => {
    refreshGenerationRef.current += 1;
    setRecountingQuery(undefined);
  }, [props.executedQuery, initialData, refreshToken]);

  React.useLayoutEffect(() => {
    setAppliedRefresh((previous) =>
      previous.executedQuery === props.executedQuery &&
      previous.initialData === initialData &&
      previous.token === previousRefreshToken.current
        ? previous
        : {
            executedQuery: props.executedQuery,
            initialData,
            token: previousRefreshToken.current,
          }
    );
  }, [props.executedQuery, initialData]);

  React.useEffect(() => {
    if (
      refreshToken === undefined ||
      refreshToken === previousRefreshToken.current
    )
      return;
    previousRefreshToken.current = refreshToken;
    // A split form save can remove a selected ID from the query even
    // after the visible pages have refreshed.
    setStaleQuery(props.executedQuery);
    const currentResults = currentResultsRef.current;
    if (
      !Array.isArray(currentResults) ||
      fetchCount === undefined ||
      fetchResults === undefined
    )
      return;

    const generation = refreshGenerationRef.current;
    fetchCount()
      .then(async (refreshedTotalCount) => {
        if (generation !== refreshGenerationRef.current) return;
        const offsets = Array.from(
          {
            length: Math.min(
              Math.ceil(currentResults.length / props.fetchSize),
              Math.ceil(refreshedTotalCount / props.fetchSize)
            ),
          },
          (_, index) => index * props.fetchSize
        ).filter((offset) =>
          currentResults
            .slice(offset, offset + props.fetchSize)
            .some((result) => result !== undefined)
        );
        const pages = await Promise.all(
          offsets.map((offset) => fetchResults(offset))
        );
        if (generation !== refreshGenerationRef.current) return;
        const refreshedResults = (
          currentResultsRef.current ?? currentResults
        ).slice();
        let refreshedResultCount = refreshedTotalCount;
        // Stop applying pages once a short page is hit, so a later full page
        // can't re-extend the array past the earliest known end of data
        for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
          const page = pages[pageIndex];
          const offset = offsets[pageIndex];
          refreshedResults.splice(offset, page.length, ...page);
          if (page.length < props.fetchSize) {
            refreshedResultCount = offset + page.length;
            break;
          }
        }
        refreshedResults.length = Math.min(
          refreshedResults.length,
          refreshedResultCount
        );
        setTotalCount(refreshedResultCount);
        setResults(refreshedResults);
        markRefreshApplied();
      })
      .catch(() => undefined);
  }, [
    fetchCount,
    fetchResults,
    markRefreshApplied,
    props.executedQuery,
    props.fetchSize,
    refreshToken,
    setResults,
    setTotalCount,
  ]);

  const canMergeTable =
    React.useContext(RecordMergingContext) && canMerge(table);

  const visibleColumns = React.useMemo(
    () =>
      fieldSpecs
        .flatMap((fieldSpec, fieldIndex) =>
          fieldSpec.isPhantom ? [] : [{ fieldSpec, fieldIndex }]
        )
        .map((column, visibleIndex) => ({ ...column, visibleIndex })),
    [fieldSpecs]
  );
  const resultFields = React.useMemo(
    () =>
      isExpressSearch
        ? fieldSpecs.map((fieldSpec) =>
            defined(
              parseQueryFields([
                serializeResource(fieldSpec.toSpQueryField()),
              ])[0]
            )
          )
        : displayedFields,
    [displayedFields, fieldSpecs, isExpressSearch]
  );
  const [formatters] = usePromise(fetchFormatters, false);
  const visibleFields = visibleColumns.map(
    ({ fieldIndex }) => resultFields[fieldIndex]
  );
  if (resultsRef !== undefined) resultsRef.current = results;

  React.useEffect(() => {
    if (results !== undefined) handleResults?.(results);
  }, [handleResults, results]);

  React.useEffect(() => {
    const scrollTop = restoreScrollTopRef?.current;
    if (
      scrollTop === undefined ||
      results === undefined ||
      restoreScrollTopRef === undefined
    )
      return;
    restoreScrollTopRef.current = undefined;
    requestAnimationFrame(() => {
      if (scrollRef?.current !== null && scrollRef?.current !== undefined)
        scrollRef.current.scrollTop = scrollTop;
    });
  }, [results, restoreScrollTopRef, scrollRef]);

  const [pickListsLoaded = false] = useAsyncState(
    React.useCallback(
      async () =>
        // Fetch all pick lists so that they are accessible synchronously later
        Promise.all(
          fieldSpecs.map(async (fieldSpec) =>
            typeof fieldSpec.parser.pickListName === 'string'
              ? fetchPickList(fieldSpec.parser.pickListName)
              : undefined
          )
        ).then(f.true),
      [fieldSpecs]
    ),
    /*
     * Loading screen is disabled because it was interrupting auto-scroll to
     * query results in query builder.
     * See https://github.com/specify/specify7/issues/1354
     */
    false
  );

  const [treeRanksLoaded = false] = useAsyncState(fetchTreeRanks, false);

  const [columnWidths, setColumnWidths] = React.useState<
    Record<number, number>
  >({});
  const [hasManualColumnResize, setHasManualColumnResize] =
    React.useState(false);
  const [showCellEllipsis, setShowCellEllipsis] = React.useState(false);

  const lastSelectedRow = React.useRef<number | undefined>(undefined);
  // Unselect all rows when the query fields change, but do not clear the
  // parent-owned selection when this component is remounted while changing
  // split-view orientation.
  const previousFieldSpecs = React.useRef(fieldSpecs);
  React.useEffect(() => {
    if (previousFieldSpecs.current === fieldSpecs) return;
    previousFieldSpecs.current = fieldSpecs;
    setSelectedRows(new Set());
    setExplicitSelection?.(emptySelection());
  }, [fieldSpecs, setSelectedRows]);

  const showResults =
    Array.isArray(results) &&
    fieldSpecs.length > 0 &&
    pickListsLoaded &&
    treeRanksLoaded;

  const scrollerRef = React.useRef<HTMLDivElement | null>(null);
  const { isFetching, handleScroll } = useInfiniteScroll(
    canFetchMore ? handleFetchMore : undefined,
    scrollerRef
  );

  const undefinedResult = results?.findIndex((row) => row === undefined);
  const loadedResults = (
    undefinedResult === -1 ? results : results?.slice(0, undefinedResult)
  ) as RA<QueryResultRow> | undefined;

  /* eslint-disable functional/prefer-readonly-type */
  const deletingRef = React.useRef<Set<number>>(new Set()); // Track recent deleted IDs to prevent duplicate deletion
  const latestProps = React.useRef(props);
  latestProps.current = props;

  const reconcileDeletedRows = React.useCallback(
    (deleted?: ReadonlySet<number>): boolean => {
      // Refresh reruns using their own saved filters.
      const reload = deleted === undefined || isRefreshPending;
      let removed = 0;
      setResults((rows) => {
        if (rows === undefined || deleted === undefined) return rows;
        // Cache gaps are unloaded rows. Shift each page by the number of
        // deleted rows before it, without compacting the gaps with filter().
        const remaining: Array<QueryResultRow | undefined> = [];
        rows.forEach((row, index) => {
          const id = row?.[queryIdField];
          if (typeof id === 'number' && deleted.has(id)) removed++;
          else remaining[index - removed] = row;
        });
        remaining.length = rows.length - removed;
        if (resultsRef !== undefined) resultsRef.current = remaining;
        return remaining;
      });
      if (removed === 0 && explicitSelection === undefined && !reload)
        return false;
      setTotalCount((totalCount) =>
        totalCount === undefined ? undefined : Math.max(0, totalCount - removed)
      );
      if (
        (explicitSelection !== undefined || reload) &&
        fetchCount !== undefined
      ) {
        const executedQuery = props.executedQuery;
        const generation = ++refreshGenerationRef.current;
        const isCurrent = (): boolean =>
          executedQueryRef.current === executedQuery &&
          generation === refreshGenerationRef.current;
        setRecountingQuery(executedQuery);
        fetchCount()
          .then(async (count) => {
            if (!isCurrent()) return;
            // Cascades can shift offsets. Reruns and form saves can change rows at the same offset.
            const reloadPage =
              reload ||
              totalCount === undefined ||
              count !== totalCount - removed;
            const page =
              count === 0
                ? []
                : reloadPage
                  ? await fetchResults?.(0)
                  : undefined;
            if (!isCurrent()) return;
            if (page !== undefined) {
              setResults(page);
              if (!retainVisibleSelection(latestProps.current, page, count))
                setStaleQuery(executedQuery);
            }
            setTotalCount(count);
            if (isRefreshPending) markRefreshApplied();
            setRecountingQuery(undefined);
          })
          .catch((error) => {
            if (!isCurrent()) return;
            setStaleQuery(executedQuery);
            setRecountingQuery(undefined);
            softFail(error);
          });
      }
      return true;
    },
    [
      resultsRef,
      setResults,
      setTotalCount,
      totalCount,
      isRefreshPending,
      markRefreshApplied,
      explicitSelection,
      fetchCount,
      fetchResults,
      props.executedQuery,
    ]
  );

  const handleDelete = React.useCallback(
    (recordId: number): void => {
      if (deletingRef.current.has(recordId)) return;
      if (!reconcileDeletedRows(new Set([recordId]))) return;
      deletingRef.current.add(recordId);
      const newSelectedRows = (selectedRows: ReadonlySet<number>) =>
        new Set(Array.from(selectedRows).filter((id) => id !== recordId));
      setSelectedRows(newSelectedRows(selectedRows));
      if (explicitSelection !== undefined) {
        setExplicitSelection?.({
          ...explicitSelection,
          ids: newSelectedRows(explicitSelection.ids),
        });
      }
      setTimeout(() => deletingRef.current.delete(recordId), 100); // Remove the record from the deletingRef
    },
    [
      reconcileDeletedRows,
      selectedRows,
      setSelectedRows,
      explicitSelection,
      setExplicitSelection,
    ]
  );

  const [deletePending, queueDelete, unverifiedQuery] = useQueryDeleteJob(
    isLoading || totalCount === undefined,
    ({ executedQuery, wholeQuery, ids: deleted }) => {
      const sameRun = executedQuery === props.executedQuery;
      if (!sameRun) {
        const current = props.executedQuery;
        if (
          current === undefined ||
          current.contextTableId !== executedQuery.contextTableId ||
          current.collectionId !== executedQuery.collectionId
        )
          return;
        // A rerun can show children deleted with a parent outside its results.
        if (
          table.name !== 'Container' &&
          !isTreeTable(table.name) &&
          deleted.size > 0 &&
          loadedResults !== undefined &&
          loadedResults.length === totalCount &&
          !loadedResults.some((row) =>
            getResultRecordIds(row).some((id) => deleted.has(id))
          )
        )
          return;
        reconcileDeletedRows();
        if (deleted.size === 0) return;
      } else if (wholeQuery) {
        refreshGenerationRef.current++;
        setRecountingQuery(undefined);
        setResults([]);
        setTotalCount(0);
        if (isRefreshPending) markRefreshApplied();
      } else reconcileDeletedRows(deleted);
      setSelectedRows(
        sameRun
          ? new Set()
          : new Set(Array.from(selectedRows).filter((id) => !deleted.has(id)))
      );
      // A user may have changed their selection while the worker was running.
      setExplicitSelection?.(
        (sameRun && wholeQuery) || explicitSelection === undefined
          ? emptySelection()
          : {
              ...explicitSelection,
              ids: new Set(
                Array.from(explicitSelection.ids).filter(
                  (id) => !deleted.has(id)
                )
              ),
            }
      );
      lastSelectedRow.current = undefined;
    }
  );

  const [showLineNumber] = userPreferences.use(
    'queryBuilder',
    'appearance',
    'showLineNumber'
  );
  const [wrapQueryResults = false] = userPreferences.use(
    'queryBuilder',
    'appearance',
    'wrapQueryResults'
  );

  const autoSizeColumns = React.useCallback((): void => {
    const tableElement = scrollerRef.current;
    if (tableElement === null || visibleColumns.length === 0) return;

    setColumnWidths(
      Object.fromEntries(
        visibleColumns.map(({ visibleIndex }) => {
          const header = tableElement.querySelector<HTMLElement>(
            `[data-query-results-header-col="${visibleIndex}"]`
          );
          const cells = Array.from(
            tableElement.querySelectorAll<HTMLElement>(
              `[data-query-results-cell-col="${visibleIndex}"]`
            )
          );
          return [
            visibleIndex,
            clampAutoSizedColumnWidth(
              Math.max(
                header?.scrollWidth ?? 0,
                header?.getBoundingClientRect().width ?? 0,
                ...cells.flatMap((cell) => [
                  cell.scrollWidth,
                  cell.getBoundingClientRect().width,
                ])
              )
            ),
          ];
        })
      )
    );
  }, [visibleColumns]);

  const resetToAutoSize = React.useCallback((): void => {
    setHasManualColumnResize(false);
    setColumnWidths({});
    setShowCellEllipsis(false);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        autoSizeColumns();
        requestAnimationFrame(() => setShowCellEllipsis(true));
      })
    );
  }, [autoSizeColumns]);

  React.useEffect(() => {
    if (
      !showResults ||
      !Array.isArray(initialData) ||
      visibleColumns.length === 0
    )
      return;
    resetToAutoSize();
  }, [
    fieldSpecs,
    initialData,
    resetToAutoSize,
    showResults,
    visibleColumns.length,
  ]);

  const handleColumnResizeStart = React.useCallback(
    (columnIndex: number, event: React.MouseEvent<HTMLDivElement>): void => {
      event.preventDefault();
      event.stopPropagation();

      setHasManualColumnResize(true);

      const tableElement = scrollerRef.current;
      if (tableElement === null) return;

      const header = tableElement.querySelector<HTMLElement>(
        `[data-query-results-header-col="${columnIndex}"]`
      );
      const startWidth =
        columnWidths[columnIndex] ?? header?.getBoundingClientRect().width ?? 0;
      const startX = event.clientX;

      const handleMove = (moveEvent: MouseEvent): void => {
        const nextWidth = clampManualColumnWidth(
          startWidth + moveEvent.clientX - startX
        );
        setColumnWidths((columnWidths) => ({
          ...columnWidths,
          [columnIndex]: nextWidth,
        }));
      };

      const handleUp = (): void => {
        setHasManualColumnResize(true);
        globalThis.removeEventListener('mousemove', handleMove);
        globalThis.removeEventListener('mouseup', handleUp);
      };

      globalThis.addEventListener('mousemove', handleMove);
      globalThis.addEventListener('mouseup', handleUp);
    },
    [columnWidths]
  );

  const isDistinct =
    typeof loadedResults?.[0]?.[0] === 'string' && loadedResults !== undefined;
  const metaColumns = (showLineNumber ? 1 : 0) + 2;

  const canBulkDelete =
    !React.useContext(ReadOnlyContext) &&
    selectedQuery !== undefined &&
    queryResource !== undefined &&
    selectedQuery.query.collectionId === undefined &&
    !isDistinct &&
    !isLoading &&
    !isRefreshPending &&
    hasBulkDeletePermission(table);
  const bulkDeleteIds =
    canBulkDelete && loadedResults !== undefined
      ? getBulkDeleteIds(selectedQuery, loadedResults, totalCount)
      : undefined;

  const queryResults = (
    <Container.Base
      className={`w-full !bg-[color:var(--form-background)] ${containerClassName}`}
    >
      <div className="flex items-center gap-2 [&>button]:self-stretch">
        <H3
          title={
            selectedQuery === undefined
              ? undefined
              : queryText.selectionCount({
                  selected: (selectedCount ?? commonText.loading()).toString(),
                  total: (totalCount ?? commonText.loading()).toString(),
                })
          }
        >
          {commonText.colonLine({
            label,
            value:
              selectedQuery !== undefined
                ? `(${selectedCount ?? commonText.loading()}/${totalCount ?? commonText.loading()})`
                : `(${
                    selectedRows.size === 0
                      ? (totalCount ?? commonText.loading())
                      : `${selectedRows.size}/${totalCount ?? commonText.loading()}`
                  })`,
          })}
        </H3>
        {props.showSelectionControls && (
          <>
            <Button.Small
              disabled={
                selectedQuery === undefined || isLoading || totalCount === 0
              }
              title={
                !supportsSelection
                  ? queryText.selectionUnavailable()
                  : undefined
              }
              onClick={(): void => {
                setExplicitSelection?.(allSelection());
                lastSelectedRow.current = undefined;
              }}
            >
              {interactionsText.selectAll()}
            </Button.Small>
          </>
        )}
        {(selectedQuery !== undefined || selectedRows.size > 0) && (
          <Button.Small
            disabled={
              isLoading ||
              (selectedQuery !== undefined &&
                isSelectionEmpty(selectedQuery.selection))
            }
            onClick={(): void => {
              setSelectedRows(new Set());
              setExplicitSelection?.(emptySelection());
              handleSelected?.([]);
              lastSelectedRow.current = undefined;
            }}
          >
            {interactionsText.deselectAll()}
          </Button.Small>
        )}
        <div className="-ml-2 flex-1" />
        {resultFields.length > 0 &&
        visibleColumns.length > 0 &&
        totalCount !== 0 ? (
          <fieldset disabled={isLoading} className="contents">
            {extraButtons}
          </fieldset>
        ) : null}
        {Array.isArray(results) &&
        Array.isArray(loadedResults) &&
        results.length > 0 &&
        typeof fetchResults === 'function' &&
        visibleColumns.length > 0 ? (
          <>
            {canMergeTable && !isLoading ? (
              <RecordMergingLink
                /*
                 * The explicit selection is only in use when the executed
                 * query supports it (i.e not distinct). Otherwise, row
                 * selection is tracked in selectedRows.
                 */
                selectedRows={
                  selectedQuery === undefined
                    ? selectedRows
                    : selectedQuery.selection.mode === 'include'
                      ? selectedQuery.selection.ids
                      : new Set()
                }
                table={table}
                onDeleted={(recordId): void => {
                  handleDelete(recordId);
                  handleDeleted?.(recordId);
                }}
                onMerged={handleMerged ?? handleReRun}
              />
            ) : undefined}
            {bulkDeleteIds !== undefined && selectedQuery !== undefined ? (
              <QueryBulkDelete
                allMatches={selectedQuery.selection.ids.size === 0}
                targetDigest={targetDigest}
                table={table}
                totalCount={totalCount ?? 0}
                recordIds={bulkDeleteIds}
                executedQuery={selectedQuery.query}
                isQueryStale={
                  props.isQueryStale === true ||
                  staleQuery === selectedQuery.query ||
                  unverifiedQuery?.executedQuery === selectedQuery.query
                }
                isPending={
                  deletePending || recountingQuery === selectedQuery.query
                }
                onQueued={({ taskId, target }): void => {
                  const wholeQuery = target.recordIds.length === 0;
                  const ids =
                    wholeQuery && loadedResults.length === totalCount
                      ? loadedResults.flatMap(getResultRecordIds)
                      : target.recordIds;
                  queueDelete({
                    taskId,
                    target: {
                      executedQuery: target.executedQuery,
                      wholeQuery,
                      ids: new Set(ids),
                    },
                  });
                }}
              />
            ) : undefined}
            {hasToolPermission('recordSets', 'create') &&
            totalCount !== 0 &&
            !isLoading ? (
              selectedQuery !== undefined ? (
                createRecordSet
              ) : selectedRows.size > 0 && !isDistinct ? (
                <CreateRecordSet
                  /*
                   * This is needed so that IDs are in the same order as they
                   * are in query results (selectedRows set may be out of order
                   * if records were selected out of order)
                   */
                  baseTableName={fieldSpecs[0].baseTable.name}
                  defaultRecordSetName={
                    (queryResource?.isNew() ?? true)
                      ? undefined
                      : queryResource?.get('name')
                  }
                  recordIds={(): RA<number> =>
                    loadedResults
                      .filter((result) =>
                        selectedRows.has(result[queryIdField] as number)
                      )
                      .map((result) => result[queryIdField] as number)
                  }
                  saveComponent={recordSetFromQueryLoading}
                />
              ) : (
                createRecordSet
              )
            ) : undefined}
            <QueryToMap
              fields={allFields}
              fieldSpecs={fieldSpecs}
              results={loadedResults}
              selectedRows={selectedRows}
              table={table}
              totalCount={totalCount}
              selectedQuery={effectiveSelectedQuery}
              exactSelectedCount={
                !hasExplicitSelection || isRefreshPending
                  ? undefined
                  : exactSelectedCount
              }
              onFetchMore={
                canFetchMore && !isFetching
                  ? async (): Promise<void> => {
                      await handleFetchMore();
                    }
                  : undefined
              }
            />
            {isDistinct ? null : (
              <SelectedQueryForms
                {...(effectiveSelectedQuery === undefined
                  ? {
                      results,
                      selectedRows,
                      totalCount,
                      onFetchMore: isFetching ? undefined : handleFetchMore,
                    }
                  : {
                      selectedQuery: effectiveSelectedQuery,
                      selectedCount: effectiveSelectedCount,
                    })}
                table={table}
                onDelete={handleDelete}
                onSaved={(): void => setStaleQuery(props.executedQuery)}
              />
            )}
          </>
        ) : undefined}
      </div>
      <div
        // REFACTOR: turn this into a reusable table component
        className={`
          grid-table auto-rows-min
          overflow-auto rounded
          ${tableClassName}
          ${showResults ? 'border-b border-gray-500' : ''}
        `}
        ref={(element): void => {
          scrollerRef.current = element;
          if (scrollRef !== undefined) scrollRef.current = element;
        }}
        role="table"
        style={{
          gridTemplateColumns: [
            ...Array.from({ length: metaColumns }).fill('min-content'),
            ...visibleColumns.map(({ visibleIndex }) =>
              typeof columnWidths[visibleIndex] === 'number'
                ? hasManualColumnResize
                  ? `${columnWidths[visibleIndex]}px`
                  : `minmax(${columnWidths[visibleIndex]}px,1fr)`
                : 'auto'
            ),
          ].join(' '),
        }}
        onScroll={showResults && !canFetchMore ? undefined : handleScroll}
      >
        {showResults && visibleColumns.length > 0 ? (
          <div role="rowgroup">
            <div role="row">
              {showLineNumber && (
                <TableHeaderCell
                  fieldSpec={undefined}
                  sortConfig={undefined}
                  onSortChange={undefined}
                />
              )}
              <TableHeaderCell
                fieldSpec={undefined}
                sortConfig={undefined}
                onSortChange={undefined}
              />
              <TableHeaderCell
                fieldSpec={undefined}
                sortConfig={undefined}
                onSortChange={undefined}
              />
              {visibleColumns.map(({ fieldSpec, fieldIndex, visibleIndex }) => (
                <TableHeaderCell
                  columnIndex={visibleIndex}
                  fieldSpec={fieldSpec}
                  formatSuffix={getResultHeaderFormatSuffix(
                    defined(resultFields[fieldIndex]),
                    visibleFields,
                    fieldSpec.table.name,
                    formatters,
                    fieldSpec.baseTable.name
                  )}
                  key={fieldIndex}
                  sortConfig={sortConfig?.[fieldIndex]}
                  onResizeStart={(event): void =>
                    handleColumnResizeStart(visibleIndex, event)
                  }
                  onSortChange={
                    typeof handleSortChange === 'function'
                      ? (sortType): void =>
                          handleSortChange?.(fieldSpec, sortType)
                      : undefined
                  }
                />
              ))}
            </div>
          </div>
        ) : null}
        <div role="rowgroup">
          {showResults &&
          visibleColumns.length > 0 &&
          Array.isArray(loadedResults) &&
          Array.isArray(initialData) ? (
            <QueryResultsTable
              fieldSpecs={fieldSpecs}
              results={loadedResults}
              showCellEllipsis={showCellEllipsis}
              selectedRows={selectedRows}
              isRecordSelected={
                selectedQuery === undefined
                  ? undefined
                  : (id) => isSelected(selectedQuery.selection, id)
              }
              table={table}
              wrapQueryResults={wrapQueryResults}
              onSelected={(rowIndex, isSelected, isShiftClick): void => {
                if (isLoading) return;
                /*
                 * If shift/ctrl/cmd key was held during click, toggle all rows
                 * between the current one, and the last selected one
                 */
                const ids = (
                  isShiftClick && typeof lastSelectedRow.current === 'number'
                    ? Array.from(
                        {
                          length:
                            Math.abs(lastSelectedRow.current - rowIndex) + 1,
                        },
                        (_, index) =>
                          Math.min(lastSelectedRow.current!, rowIndex) + index
                      )
                    : [rowIndex]
                ).flatMap((rowIndex) =>
                  getResultRecordIds(loadedResults[rowIndex])
                );
                if (selectedQuery !== undefined) {
                  const next = selectRecords(
                    selectedQuery.selection,
                    ids,
                    isSelected
                  );
                  if (next.ids.size > maxSelectionIds) {
                    raise(
                      new Error(
                        queryText.selectionLimit({ limit: maxSelectionIds })
                      )
                    );
                    return;
                  }
                  setExplicitSelection?.(next);
                  lastSelectedRow.current = rowIndex;
                  return;
                }
                const newSelectedRows = [
                  ...Array.from(selectedRows).filter(
                    (id) => isSelected || !ids.includes(id)
                  ),
                  ...(isSelected ? ids : []),
                ];
                const uniqueSelectedRows = Array.from(new Set(newSelectedRows));
                setSelectedRows(new Set(newSelectedRows));
                handleSelected?.(uniqueSelectedRows);

                lastSelectedRow.current = rowIndex;
              }}
            />
          ) : undefined}
          {isLoading ||
          isFetching ||
          (!showResults && Array.isArray(results)) ? (
            <div className="col-span-full" role="cell">
              {loadingGif}
            </div>
          ) : undefined}
        </div>
      </div>
    </Container.Base>
  );

  return renderSplitPane === undefined ? (
    queryResults
  ) : (
    <SplitView
      isHorizontal={splitHorizontal ?? true}
      isSplit={isSplit}
      primaryPane={queryResults}
      primaryPaneKey="query-results"
      primaryPaneMaxWidth={splitPrimaryPaneMaxWidth}
      secondaryPane={
        isSplit !== false ? (
          renderSplitPane({
            results: results ?? [],
            selectedRows,
            totalCount,
            selectedQuery: effectiveSelectedQuery,
            selectedCount: effectiveSelectedCount,
            onFetchMore: canFetchMore ? handleFetchMore : undefined,
            onDelete: handleDelete,
          })
        ) : (
          <></>
        )
      }
      secondaryPaneKey="split-pane"
    />
  );
}

function TableHeaderCell({
  columnIndex,
  fieldSpec,
  formatSuffix,
  sortConfig,
  onSortChange: handleSortChange,
  onResizeStart: handleResizeStart,
}: {
  readonly columnIndex?: number;
  readonly fieldSpec: QueryFieldSpec | undefined;
  readonly formatSuffix?: string;
  readonly sortConfig: QueryField['sortType'];
  readonly onSortChange?: (sortType: QueryField['sortType']) => void;
  readonly onResizeStart?: (event: React.MouseEvent<HTMLDivElement>) => void;
}): JSX.Element {
  // TableName refers to the table the field is from, not the base table name of the query
  const tableName = fieldSpec?.table?.name;

  const content =
    typeof fieldSpec === 'object' ? (
      <span className="flex min-w-0 items-center gap-1 overflow-hidden">
        {tableName && <TableIcon label name={tableName} />}
        <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
          {generateMappingPathPreview(
            fieldSpec.baseTable.name,
            fieldSpec.toMappingPath()
          )}
          {formatSuffix}
        </span>
      </span>
    ) : undefined;

  return (
    <div
      className="bg-brand-100 dark:bg-brand-400 sticky relative z-[2] w-full
        min-w-0 overflow-hidden border-b border-gray-500 p-1 [inset-block-start:_0]"
      data-query-results-header-col={columnIndex}
      role={typeof content === 'object' ? `columnheader` : 'cell'}
    >
      {typeof handleSortChange === 'function' ? (
        <Button.LikeLink
          className="flex w-full min-w-0 items-center gap-1 overflow-hidden"
          onClick={(): void =>
            handleSortChange?.(
              sortTypes[(sortTypes.indexOf(sortConfig) + 1) % sortTypes.length]
            )
          }
        >
          {content}
          {typeof sortConfig === 'string' && (
            <SortIndicator
              fieldName="field"
              sortConfig={{
                sortField: 'field',
                ascending: sortConfig === 'ascending',
              }}
            />
          )}
        </Button.LikeLink>
      ) : (
        content
      )}
      {typeof columnIndex === 'number' && (
        <div
          aria-label="Resize column"
          className="absolute inset-y-0 right-0 z-20 w-2 cursor-col-resize
            touch-none before:absolute before:inset-y-0 before:right-0
            before:w-px before:bg-gray-500 before:content-['']"
          role="separator"
          onMouseDown={handleResizeStart}
        />
      )}
    </div>
  );
}

const fetchTreeRanks = async (): Promise<true> => treeRanksPromise.then(f.true);

/** Record ID column index in Query Results when not in distinct mode */
export { queryIdField } from './selection';

/**
 * Get the IDs of the records a query result row represents. In distinct mode,
 * the ID column contains a comma-separated list of the IDs of all the records
 * aggregated into the row.
 */
export function getResultRecordIds(row: QueryResultRow): RA<number> {
  const rawId = row[queryIdField];
  if (typeof rawId === 'number') return Number.isFinite(rawId) ? [rawId] : [];
  return typeof rawId === 'string'
    ? filterArray(rawId.split(',').map(f.parseInt))
    : [];
}

/** Whether all records represented by a query result row are selected */
export function isResultRowSelected(
  row: QueryResultRow,
  selectedRows: ReadonlySet<number>
): boolean {
  const recordIds = getResultRecordIds(row);
  return recordIds.length > 0 && recordIds.every((id) => selectedRows.has(id));
}

// The bulk endpoint interprets [] as the entire query. Never send a partial
// list or turn a selection with no matching records into a whole-query delete.
function getBulkDeleteIds(
  { query, selection }: SelectedQuery,
  rows: RA<QueryResultRow | undefined>,
  totalCount: number | undefined
): RA<number> | undefined {
  if (selection.mode === 'include' && selection.ids.size > 0)
    return Array.from(selection.ids);
  if (selection.ids.size === 0 && query.recordSetId === undefined) return [];

  // The worker cannot apply exclusions or a Record Set filter yet.
  if (rows.length !== totalCount) return undefined;
  const ids = new Set<number>();
  for (const row of rows) {
    const id = row?.[queryIdField];
    if (typeof id !== 'number') return undefined;
    if (!selection.ids.has(id)) ids.add(id);
  }
  return ids.size > 0 ? Array.from(ids) : undefined;
}

export function canMerge(table: SpecifyTable): boolean {
  const isEmbeddedCollectingEvent = schema.embeddedCollectingEvent;
  const isEmbeddedPaleoContext = schema.embeddedPaleoContext;
  const canMerge =
    hasPermission('/record/merge', 'update') &&
    hasTablePermission(table.name, 'update');
  const canMergePaleoContext =
    table.name === 'PaleoContext' && !isEmbeddedPaleoContext && canMerge;
  const canMergeCollectingEvent =
    table.name === 'CollectingEvent' && !isEmbeddedCollectingEvent && canMerge;
  const canMergeOtherTables =
    table.name !== 'PaleoContext' &&
    table.name !== 'CollectingEvent' &&
    canMerge;
  return canMergeOtherTables || canMergePaleoContext || canMergeCollectingEvent;
}
