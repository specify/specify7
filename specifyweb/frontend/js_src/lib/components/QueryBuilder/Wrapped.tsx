import React from 'react';

import { useUnloadProtect } from '../../hooks/navigation';
import { useResource } from '../../hooks/resource';
import { useAsyncState, usePromise } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { useCachedState } from '../../hooks/useCachedState';
import { useErrorContext } from '../../hooks/useErrorContext';
import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { smoothScroll } from '../../utils/dom';
import { f } from '../../utils/functools';
import type { RA } from '../../utils/types';
import { filterArray, localized } from '../../utils/types';
import { throttle } from '../../utils/utils';
import { Container } from '../Atoms';
import { Button } from '../Atoms/Button';
import { Form } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { ReadOnlyContext } from '../Core/Contexts';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { idFromUrl } from '../DataModel/resource';
import { serializeResource } from '../DataModel/serializers';
import { getTableById } from '../DataModel/tables';
import type { RecordSet, SpQuery, SpQueryField } from '../DataModel/types';
import { fetchFormatters } from '../Formatters/formatters';
import { useMenuItem } from '../Header/MenuContext';
import { isTreeTable, treeRanksPromise } from '../InitialContext/treeRanks';
import { userInformation } from '../InitialContext/userInformation';
import { useTitle } from '../Molecules/AppTitle';
import { hasPermission, hasToolPermission } from '../Permissions/helpers';
import { userPreferences } from '../Preferences/userPreferences';
import { QueryBuilderSkeleton } from '../SkeletonLoaders/QueryBuilder';
import {
  getMappedFields,
  mappingPathIsComplete,
  mutateMappingPath,
} from '../WbPlanView/helpers';
import type { MappingPath } from '../WbPlanView/Mapper';
import { getMappingLineProps } from '../WbPlanView/LineComponents';
import { MappingView } from '../WbPlanView/MapperComponents';
import {
  anyTreeRank,
  emptyMapping,
  formattedEntry,
  formatTreeRank,
  valueIsTreeRank,
} from '../WbPlanView/mappingHelpers';
import { getMappingLineData } from '../WbPlanView/navigator';
import { navigatorSpecs } from '../WbPlanView/navigatorSpecs';
import { CheckReadAccess } from './CheckReadAccess';
import { IsQueryBasicContext, useQueryViewPref } from './Context';
import { QueryFields } from './Fields';
import type { BasicViewLabels } from './Fields';
import { QueryFieldSpec } from './fieldSpec';
import { QueryFromMap } from './FromMap';
import { QueryHeader } from './Header';
import {
  nextAvailableQueryFormat,
  parseQueryFields,
  queryFieldFormatType,
  unParseQueryFields,
  getUsedQueryFormats,
  getDefaultQueryFormat,
  attachmentUrlAggregator,
} from './helpers';
import type { QueryField } from './helpers';
import { QueryBuilderResults } from './QueryBuilderResults';
import { completeQueryFields, queryPropertiesEqual } from './reconcileQuery';
import { getInitialState, reducer } from './reducer';
import type { QueryResultRow } from './Results';
import { QueryToolbar } from './Toolbar';
import { useQueryExecution } from './useQueryExecution';
import { useQueryRefresh } from './useQueryRefresh';
import { useQuerySplitView } from './useQuerySplitView';

const fetchTreeRanks = async (): Promise<true> => treeRanksPromise.then(f.true);

// Use this state while real state is being resolved
const pendingState = {
  type: 'MainState',
  fields: [],
  showMappingView: true,
  mappingView: [emptyMapping],
  queryRunCount: 0,
  openedElement: { line: 1, index: undefined },
  baseTableName: 'CollectionObject',
} as const;

export function QueryBuilder(
  props: Parameters<typeof Wrapped>[0]
): JSX.Element | null {
  useMenuItem('queries');
  const [treeRanksLoaded = false] = useAsyncState(fetchTreeRanks, false);
  return treeRanksLoaded ? <Wrapped {...props} /> : <QueryBuilderSkeleton />;
}

function Wrapped({
  query: queryResource,
  recordSet,
  forceCollection,
  isEmbedded = false,
  className = '',
  autoRun = false,
  defaultBasicView = false,
  // If present, this callback is called when query results are selected
  onSelected: handleSelected,
  onChange: handleChange,
  renderFieldPrefix,
  basicViewLabels,
  canRemoveField,
  isFieldReadOnly,
}: {
  readonly query: SpecifyResource<SpQuery>;
  readonly recordSet?: SpecifyResource<RecordSet>;
  readonly forceCollection: number | undefined;
  readonly isEmbedded?: boolean;
  readonly className?: string;
  readonly autoRun?: boolean;
  readonly defaultBasicView?: boolean;
  readonly onSelected?: (selected: RA<number>) => void;
  readonly onChange?: (props: {
    readonly fields: RA<SerializedResource<SpQueryField>>;
    readonly fieldIdentities?: RA<QueryField>;
    readonly isDistinct: boolean | null;
    readonly searchSynonymy: boolean | null;
    readonly isSeries: boolean | null;
  }) => void;
  readonly renderFieldPrefix?: (field: QueryField, line: number) => JSX.Element;
  readonly basicViewLabels?: Partial<BasicViewLabels>;
  readonly canRemoveField?: (field: QueryField, line: number) => boolean;
  readonly isFieldReadOnly?: (field: QueryField, line: number) => boolean;
}): JSX.Element {
  const [query, setQuery] = useResource(queryResource);
  useErrorContext('query', query);

  const [treeRanksLoaded = false] = useAsyncState(fetchTreeRanks, false);

  const table = getTableById(query.contextTableId);

  const buildInitialState = React.useCallback(
    () =>
      getInitialState({
        query,
        queryResource,
        table,
        autoRun,
      }),
    [queryResource, table, autoRun]
  );

  const [showMappingView = true, _] = useCachedState(
    'queryBuilder',
    'showMappingView'
  );

  const [state, dispatch] = React.useReducer(reducer, pendingState);
  const formatSelectionRequestId = React.useRef(0);
  const [formatSelectionRequest, setFormatSelectionRequest] = React.useState<{
    readonly fieldId: number;
    readonly requestId: number;
  }>();
  const openFormatSelection = (fieldId: number): void =>
    setFormatSelectionRequest({
      fieldId,
      requestId: ++formatSelectionRequestId.current,
    });

  const initialFields = React.useRef<string>('');
  const [saveRequired, setSaveRequired] = React.useState(false);

  React.useEffect(() => {
    const initialState = buildInitialState();
    setFormatSelectionRequest(undefined);
    dispatch({
      type: 'ResetStateAction',
      state: initialState,
    });
    initialFields.current = JSON.stringify(initialState.fields);
  }, [buildInitialState]);
  useErrorContext('state', state);

  React.useEffect(() => {
    if (state === pendingState) return;
    const fields = unParseQueryFields(state.baseTableName, state.fields);
    const completeFields = state.fields.filter(({ mappingPath }) =>
      mappingPathIsComplete(mappingPath)
    );
    handleChange?.({
      fields,
      fieldIdentities: fields.map(({ position }) => completeFields[position]),
      isDistinct: query.selectDistinct,
      searchSynonymy: query.searchSynonymy,
      isSeries: query.smushed,
    });
  }, [state, query.selectDistinct, query.searchSynonymy, query.smushed]);

  /**
   * If tried to save a query, enforce the field length limit for the
   * startValue field.
   * Until query is saved, that limit does not matter as ephemeral query
   * does not care about field length limits.
   * This allows for executing a query with a long value for the "IN" filter.
   */
  const [triedToSave, handleTriedToSave] = useBooleanState();

  const [showHiddenFields = false, setShowHiddenFields] = useCachedState(
    'queryBuilder',
    'showHiddenFields'
  );

  const [formatters] = usePromise(fetchFormatters, false);
  const availableFormats = (mappingPath: MappingPath): RA<string> => {
    const type = queryFieldFormatType(mappingPath, state.baseTableName);
    if (type === undefined || formatters === undefined) return [];
    const tableName = QueryFieldSpec.fromPath(state.baseTableName, mappingPath)
      .table.name;
    const definitions =
      type === 'formatter'
        ? formatters.formatters.map(({ table, name, isDefault }) => ({
            table,
            name,
            isDefault,
          }))
        : formatters.aggregators.map(({ table, name, isDefault }) => ({
            table,
            name,
            isDefault,
          }));
    const names = definitions
      .filter(({ table }) => table?.name === tableName)
      .sort(
        ({ isDefault: left }, { isDefault: right }) =>
          Number(right) - Number(left)
      )
      .map(({ name }) => name);
    const urlAggregator =
      type === 'aggregator' ? attachmentUrlAggregator(tableName) : undefined;
    return urlAggregator === undefined || names.includes(urlAggregator)
      ? names
      : [...names, urlAggregator];
  };
  const usedFormats = (mappingPath: MappingPath): ReadonlySet<string> =>
    getUsedQueryFormats(state.fields, mappingPath, state.baseTableName);
  const nextFormat = (mappingPath: MappingPath): string | undefined =>
    nextAvailableQueryFormat(
      state.fields,
      mappingPath,
      availableFormats(mappingPath),
      state.baseTableName,
      (() => {
        const type = queryFieldFormatType(mappingPath, state.baseTableName);
        if (type === undefined || formatters === undefined) return undefined;
        const table = QueryFieldSpec.fromPath(
          state.baseTableName,
          mappingPath
        ).table;
        const definitions = [
          ...(type === 'formatter'
            ? formatters.formatters
            : formatters.aggregators),
        ].filter((definition) => definition.table?.name === table.name);
        return getDefaultQueryFormat(
          definitions,
          type === 'formatter' ? table.getFormat() : undefined,
          type === 'formatter'
        );
      })() ?? null
    );
  const canAddMapping = (mappingPath: MappingPath): boolean =>
    queryFieldFormatType(mappingPath, state.baseTableName) === undefined
      ? !getMappedFields(state.fields, mappingPath.slice(0, -1)).includes(
          mappingPath.at(-1)!
        )
      : usedFormats(mappingPath).size === 0 ||
        nextFormat(mappingPath) !== undefined;

  const handleAddField = (mappingPath = state.mappingView): void => {
    const id = Math.max(-1, ...state.fields.map(({ id }) => id)) + 1;
    const hasExistingFormat = usedFormats(mappingPath).size > 0;
    dispatch({
      type: 'ChangeFieldsAction',
      fields: [
        ...state.fields,
        {
          id,
          sourceStringId: QueryFieldSpec.fromPath(
            state.baseTableName,
            mappingPath
          ).toSpQueryAttributes().stringId,
          mappingPath,
          sortType: undefined,
          filters: [
            {
              type: 'any',
              startValue: '',
              isNot: false,
              isStrict: false,
              fieldFormat: nextFormat(mappingPath),
            },
          ],
          isDisplay: true,
        },
      ],
    });
    if (queryFieldFormatType(mappingPath, state.baseTableName) !== undefined) {
      if (hasExistingFormat) openFormatSelection(id);
      else setFormatSelectionRequest(undefined);
    }
  };

  const serializeQueryFields = (
    fields: typeof state.fields = state.fields
  ): ReturnType<typeof unParseQueryFields> =>
    completeQueryFields(
      serializeResource(queryResource),
      unParseQueryFields(state.baseTableName, fields)
    );

  const { savedQuery, refreshQuery, conflictDialog } = useQueryRefresh(
    queryResource,
    () => ({
      ...serializeResource(queryResource),
      fields: serializeQueryFields(),
    }),
    (definition): void => {
      const fields = parseQueryFields(definition.fields);
      const nextId = Math.max(-1, ...fields.map(({ id }) => id)) + 1;
      initialFields.current = JSON.stringify(
        parseQueryFields(savedQuery.current.fields)
      );
      dispatch({
        type: 'ChangeFieldsAction',
        fields: [
          ...fields,
          ...state.fields
            .filter(({ mappingPath }) => !mappingPathIsComplete(mappingPath))
            .map((field, index) => ({ ...field, id: nextId + index })),
        ],
      });
    }
  );
  const checkForChanges = React.useMemo(
    () =>
      throttle(
        () =>
          setSaveRequired(
            autoRun ||
              (state !== pendingState &&
                (initialFields.current !== JSON.stringify(state.fields) ||
                  !queryPropertiesEqual(savedQuery.current, query)))
          ),
        200
      ),
    [query, state.fields, autoRun]
  );
  React.useEffect(checkForChanges, [checkForChanges]);

  const isShared =
    !queryResource.isNew() &&
    idFromUrl(query.specifyUser) !== userInformation.id;
  const sharedFieldsChanged =
    isShared && initialFields.current !== JSON.stringify(state.fields);
  const sharedOptionsChanged =
    isShared && !queryPropertiesEqual(savedQuery.current, query);
  const getQueryFieldRecords =
    saveRequired || sharedFieldsChanged ? serializeQueryFields : undefined;

  const { isCountOnly, runQuery } = useQueryExecution({
    query,
    onRun: (): void => dispatch({ type: 'RunQueryAction' }),
  });

  function scheduleRun(type: 'count' | 'regular'): void {
    /*
     * If a filter for a query field was changed, and the <input> is
     * still focused, the new value is not yet in global state.
     * The value would be in global state after onBlur on <input>.
     * If user hits "Enter", the form submission event is fired before
     * onBlur (at least in Chrome and Firefox), and the query is run
     * with the stale query field filter. This does not happen if query
     * is run by pressing the "Query" button as that triggers onBlur
     *
     * The workaround is to check if input field is focused before
     * submitting the query, and if it is, trigger blur, wait for
     * global state to get updated and only then re run the query.
     *
     * See more: https://github.com/specify/specify7/issues/1647
     */
    const focusedInput =
      document.activeElement?.tagName === 'INPUT'
        ? (document.activeElement as HTMLInputElement)
        : undefined;
    if (typeof focusedInput === 'object' && focusedInput.type !== 'submit') {
      // Trigger onBlur handler that parses the filter field value
      focusedInput.blur();
      // Return focus back to the field
      focusedInput.focus();
      // ReRun the query after React propagates the change
      setPendingRun(type);
    } else runQuery(type);
  }

  /*
   * Require only one of these permissions as query builder could be useful with
   * just one of these
   */
  const hasAccess =
    hasPermission('/querybuilder/query', 'execute') ||
    hasToolPermission(
      'queryBuilder',
      queryResource.isNew() ? 'create' : 'update'
    );
  const inheritedReadOnly = React.useContext(ReadOnlyContext);
  const isReadOnly = inheritedReadOnly || !hasAccess;
  // The Batch Edit shortcut can discard a sort without losing other edits.
  const fieldsWithoutSort = (fields: RA<QueryField>): string =>
    JSON.stringify(fields.map((field) => ({ ...field, sortType: undefined })));
  const sharedSortChanged =
    sharedFieldsChanged &&
    !sharedOptionsChanged &&
    fieldsWithoutSort(state.fields) ===
      fieldsWithoutSort(parseQueryFields(savedQuery.current.fields));

  const promptToSave =
    !isEmbedded &&
    !isReadOnly &&
    (isShared
      ? sharedOptionsChanged || (sharedFieldsChanged && !sharedSortChanged)
      : saveRequired);

  const unsetUnloadProtect = useUnloadProtect(
    promptToSave,
    queryText.queryUnloadProtect()
  );

  const getMappedFieldsBind = (mappingPath: MappingPath): RA<string> =>
    getMappedFields(state.fields, mappingPath).filter(
      (name) =>
        queryFieldFormatType([...mappingPath, name], state.baseTableName) ===
          undefined || !canAddMapping([...mappingPath, name])
    );
  const mapButtonEnabled =
    !isReadOnly &&
    mappingPathIsComplete(state.mappingView) &&
    canAddMapping(state.mappingView);

  // Scroll down to query results when pressed the "Query" button
  const [form, setForm] = React.useState<HTMLFormElement | null>(null);
  React.useEffect(
    () =>
      state.queryRunCount !== 0 && form !== null
        ? smoothScroll(form, form.scrollHeight)
        : undefined,
    [state.queryRunCount, form]
  );

  useTitle(localized(query.name));

  const [pendingRun, setPendingRun] = React.useState<
    'count' | 'regular' | undefined
  >(undefined);
  React.useEffect(() => {
    if (pendingRun === undefined) return;
    runQuery(pendingRun);
    setPendingRun(undefined);
    // Only reRun when pendingRun, not when runQuery changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRun]);

  const [isScrolledTop, handleScrollTop, handleScrolledDown] =
    useBooleanState(true);

  const [mapFieldIndex, setMapFieldIndex] = React.useState<number | undefined>(
    undefined
  );

  const [stickyScrolling] = userPreferences.use(
    'queryBuilder',
    'behavior',
    'stickyScrolling'
  );
  const resultsShown = state.queryRunCount !== 0;
  const [isBasic] = useQueryViewPref(query.id, defaultBasicView);

  const resultsRef = React.useRef<RA<QueryResultRow | undefined> | undefined>(
    undefined
  );
  const {
    selectedRows,
    setSelectedRows,
    selectedIndex,
    setSelectedIndex,
    isSplit,
    canUseHorizontalSplit,
    isHorizontal,
    maximumPrimaryPaneWidth,
    splitViewRef,
    toggleSplit,
    toggleOrientation,
    onResults: handleSplitViewResults,
  } = useQuerySplitView(state.queryRunCount);

  const showSeries = React.useMemo(
    () =>
      table.name === 'CollectionObject' &&
      state.fields.some(
        (field) => field.mappingPath[0] === 'catalogNumber' && field.isDisplay
      ),
    [state, table.name]
  );
  const fieldsInitialized = state !== pendingState;

  React.useEffect(() => {
    if (fieldsInitialized && !showSeries && !isShared)
      setQuery({
        ...query,
        smushed: false,
      });
  }, [fieldsInitialized, showSeries, isShared]);

  return treeRanksLoaded ? (
    <ReadOnlyContext.Provider value={isReadOnly}>
      <IsQueryBasicContext.Provider value={isBasic}>
        <Container.Full
          className={`min-w-0 max-w-full overflow-hidden ${isEmbedded ? 'py-0' : ''} ${className}`}
          onClick={
            state.openedElement.index === undefined
              ? undefined
              : (event): void =>
                  (event.target as HTMLElement).closest(
                    '.custom-select-closed-list'
                  ) === null &&
                  (event.target as HTMLElement).closest(
                    '.custom-select-options-list'
                  ) === null
                    ? dispatch({
                        type: 'ChangeOpenedElementAction',
                        line: state.openedElement.line,
                        index: undefined,
                      })
                    : undefined
          }
        >
          {typeof mapFieldIndex === 'number' && (
            <QueryFromMap
              fields={state.fields}
              lineNumber={mapFieldIndex}
              onChange={(fields): void =>
                dispatch({ type: 'ChangeFieldsAction', fields })
              }
              onClose={(): void => setMapFieldIndex(undefined)}
            />
          )}
          {/*
           * FEATURE: For embedded queries, add a button to open query in new tab
           *   See https://github.com/specify/specify7/issues/3000
           */}
          <QueryHeader
            savedDefinition={savedQuery.current}
            isShared={isShared}
            canCloneShared={
              isShared &&
              !inheritedReadOnly &&
              hasToolPermission('queryBuilder', 'create')
            }
            form={form}
            getQueryFieldRecords={getQueryFieldRecords}
            defaultBasicView={defaultBasicView}
            isEmbedded={isEmbedded}
            isScrolledTop={isScrolledTop}
            query={query}
            queryResource={queryResource}
            recordSet={recordSet}
            saveRequired={saveRequired}
            state={state}
            unsetUnloadProtect={unsetUnloadProtect}
            onRefresh={refreshQuery}
            onSaved={(): void => {
              setSaveRequired(false);
              initialFields.current = JSON.stringify(state.fields);
              savedQuery.current = serializeResource(queryResource);
              dispatch({ type: 'SavedQueryAction' });
            }}
            onTriedToSave={handleTriedToSave}
            isSplit={isSplit}
            canUseHorizontalSplit={canUseHorizontalSplit}
            isHorizontal={isHorizontal}
            onToggleSplit={toggleSplit}
            onToggleOrientation={toggleOrientation}
          />
          {conflictDialog}
          <CheckReadAccess query={query} />
          <Form
            className={`
              -mx-4 grid h-full min-w-0 gap-4 overflow-y-auto px-4
              ${stickyScrolling ? 'snap-y snap-proximity' : ''}
              ${resultsShown ? 'sm:grid-rows-[100%_100%]' : 'grid-rows-[100%]'}
            `}
            forwardRef={setForm}
            onScroll={(): void =>
              /*
               * Dividing by 4 results in button appearing only once user scrolled
               * 50% past the first half of the page
               */
              form === null || form.scrollTop < form.scrollHeight / 4
                ? handleScrollTop()
                : handleScrolledDown()
            }
            onSubmit={(): void => scheduleRun('regular')}
          >
            <div className="flex min-w-0 snap-start flex-col gap-4 overflow-y-auto">
              {showMappingView && (
                <MappingView
                  baseTableName={state.baseTableName}
                  mappingElementProps={getMappingLineProps({
                    mappingLineData: getMappingLineData({
                      baseTableName: state.baseTableName,
                      mappingPath: state.mappingView,
                      showHiddenFields,
                      generateFieldData: 'all',
                      spec: navigatorSpecs.queryBuilder,
                      getMappedFields: getMappedFieldsBind,
                    }),
                    customSelectType: 'OPENED_LIST',
                    onChange({ isDoubleClick, ...rest }) {
                      if (isDoubleClick && mapButtonEnabled) handleAddField();
                      else if (
                        isDoubleClick &&
                        rest.isRelationship &&
                        !isReadOnly
                      ) {
                        const isTree =
                          typeof rest.newTableName === 'string' &&
                          isTreeTable(rest.newTableName);

                        const newMappingPath = filterArray([
                          ...state.mappingView.slice(0, -1),
                          isTree && !valueIsTreeRank(state.mappingView.at(-2))
                            ? formatTreeRank(anyTreeRank)
                            : undefined,
                          /*
                           * Use fullName instead of (formatted) for specific
                           * tree ranks
                           * Specifc tree ranks can not be formatted and use
                           * fullName instead. See #3026
                           */
                          !isTree ||
                          state.mappingView.at(-2) ===
                            formatTreeRank(anyTreeRank)
                            ? formattedEntry
                            : 'fullName',
                        ]);
                        if (canAddMapping(newMappingPath))
                          handleAddField(newMappingPath);
                      } else
                        dispatch({
                          type: 'ChangeSelectElementValueAction',
                          line: 'mappingView',
                          ...rest,
                        });
                    },
                  })}
                  showHiddenFields={showHiddenFields}
                  searchSpec={navigatorSpecs.queryBuilder}
                  onSelectSearchResult={(mappingPath): void => {
                    dispatch({ type: 'SetMappingViewAction', mappingPath });
                    if (
                      !isReadOnly &&
                      mappingPathIsComplete(mappingPath) &&
                      !getMappedFieldsBind(mappingPath.slice(0, -1)).includes(
                        mappingPath.at(-1)!
                      )
                    )
                      handleAddField(mappingPath);
                  }}
                >
                  {isReadOnly ? undefined : (
                    <Button.Small
                      aria-label={commonText.add()}
                      className="justify-center p-2"
                      disabled={!mapButtonEnabled}
                      title={queryText.newButtonDescription()}
                      onClick={f.zero(handleAddField)}
                    >
                      {icons.plus}
                    </Button.Small>
                  )}
                </MappingView>
              )}
              <QueryFields
                basicViewLabels={{
                  field: basicViewLabels?.field ?? queryText.queryField(),
                  filter: basicViewLabels?.filter ?? commonText.filter(),
                  options: basicViewLabels?.options ?? queryText.queryOptions(),
                  prefix: basicViewLabels?.prefix,
                }}
                baseTableName={state.baseTableName}
                enforceLengthLimit={triedToSave}
                fields={state.fields}
                formatSelectionRequest={formatSelectionRequest}
                getMappedFields={getMappedFieldsBind}
                openedElement={state.openedElement}
                showHiddenFields={showHiddenFields}
                onChangeField={
                  isReadOnly
                    ? undefined
                    : (line, field): void =>
                        dispatch({
                          type: 'ChangeFieldAction',
                          line,
                          field,
                        })
                }
                onChangeFields={
                  isReadOnly
                    ? undefined
                    : (fields): void =>
                        dispatch({
                          type: 'ChangeFieldsAction',
                          fields,
                        })
                }
                renderFieldPrefix={renderFieldPrefix}
                canRemoveField={canRemoveField}
                isFieldReadOnly={isFieldReadOnly}
                onClose={(): void =>
                  dispatch({
                    type: 'ChangeOpenedElementAction',
                    line: state.openedElement.line,
                    index: undefined,
                  })
                }
                onLineFocus={
                  isReadOnly
                    ? undefined
                    : (line): void =>
                        state.openedElement.line === line
                          ? undefined
                          : dispatch({
                              type: 'FocusLineAction',
                              line,
                            })
                }
                onLineMove={
                  isReadOnly
                    ? undefined
                    : (line, direction): void =>
                        dispatch({
                          type: 'LineMoveAction',
                          line,
                          direction,
                        })
                }
                onMappingChange={
                  isReadOnly
                    ? undefined
                    : (line, payload): void => {
                        const path = mutateMappingPath({
                          ...payload,
                          mappingPath: state.fields[line].mappingPath,
                          ignoreToMany: true,
                        });
                        if (
                          mappingPathIsComplete(path) &&
                          queryFieldFormatType(path, state.baseTableName) !==
                            undefined &&
                          JSON.stringify(path) !==
                            JSON.stringify(state.fields[line].mappingPath)
                        ) {
                          const format = nextFormat(path);
                          const hasExistingFormat = usedFormats(path).size > 0;
                          if (hasExistingFormat && format === undefined) return;
                          dispatch({
                            type: 'ChangeFieldAction',
                            line,
                            field: {
                              ...state.fields[line],
                              mappingPath: path,
                              filters: state.fields[line].filters.map(
                                (filter) =>
                                  filter.type === 'any'
                                    ? { ...filter, fieldFormat: format }
                                    : filter
                              ),
                            },
                          });
                          if (hasExistingFormat)
                            openFormatSelection(state.fields[line].id);
                          else setFormatSelectionRequest(undefined);
                          return;
                        }
                        dispatch({
                          type: 'ChangeSelectElementValueAction',
                          line,
                          ...payload,
                        });
                      }
                }
                onOpen={(line, index): void =>
                  dispatch({
                    type: 'ChangeOpenedElementAction',
                    line,
                    index,
                  })
                }
                onOpenMap={setMapFieldIndex}
                onRemoveField={
                  isReadOnly
                    ? undefined
                    : (line): void =>
                        dispatch({
                          type: 'ChangeFieldsAction',
                          fields: state.fields.filter(
                            (_, index) => index !== line
                          ),
                        })
                }
              />
              <QueryToolbar
                isDistinct={query.selectDistinct ?? false}
                isEmbedded={isEmbedded}
                isSeries={query.smushed ?? false}
                searchSynonymy={query.searchSynonymy ?? false}
                showHiddenFields={showHiddenFields}
                showSeries={showSeries}
                tableName={table.name}
                onScheduleCountOnlyRun={(): void => scheduleRun('count')}
                onScheduleRun={(): void => scheduleRun('regular')}
                onSubmitClick={(): void =>
                  /*
                   * If form has no validation issues, the <Form onSubmit> will
                   * take care of running the query. If form has issues, we
                   * still want to execute the query (Form onSubmit is not fired
                   * in that case so we have to do it manually)
                   */
                  isEmbedded || form?.checkValidity() === false
                    ? scheduleRun('regular')
                    : undefined
                }
                onToggleDistinct={(): void => {
                  setQuery({
                    ...query,
                    selectDistinct: !(query.selectDistinct ?? false),
                  });
                  setSaveRequired(true);
                }}
                onToggleHidden={setShowHiddenFields}
                onToggleSearchSynonymy={(): void => {
                  setQuery({
                    ...query,
                    searchSynonymy: !(query.searchSynonymy ?? false),
                  });
                  setSaveRequired(true);
                }}
                onToggleSeries={(): void => {
                  setQuery({
                    ...query,
                    smushed: !(query.smushed ?? false),
                  });
                }}
              />
            </div>
            <ReadOnlyContext.Provider value={inheritedReadOnly || !hasAccess}>
              <QueryBuilderResults
                enableBulkSelection={handleSelected === undefined}
                forceCollection={forceCollection}
                getQueryFieldRecords={getQueryFieldRecords}
                isCountOnly={isCountOnly}
                isHorizontal={isHorizontal}
                isReadOnly={inheritedReadOnly || !hasAccess}
                isSplit={isSplit}
                maximumPrimaryPaneWidth={maximumPrimaryPaneWidth}
                query={query}
                queryResource={queryResource}
                recordSet={recordSet}
                resultsRef={resultsRef}
                saveRequired={
                  isShared
                    ? sharedFieldsChanged || sharedOptionsChanged
                    : saveRequired
                }
                selectedIndex={selectedIndex}
                selectedRows={selectedRows}
                setSelectedIndex={setSelectedIndex}
                setSelectedRows={setSelectedRows}
                splitViewRef={splitViewRef}
                state={state}
                table={table}
                onTriedToSave={handleTriedToSave}
                unsetUnloadProtect={unsetUnloadProtect}
                onReRun={(): void => dispatch({ type: 'RunQueryAction' })}
                onResults={handleSplitViewResults}
                onSelected={(ids): void => {
                  setSelectedIndex(Math.max(0, ids.length - 1));
                  handleSelected?.(ids);
                }}
                onSortChange={(fields): void => {
                  dispatch({ type: 'ChangeFieldsAction', fields });
                  runQuery('regular');
                }}
                onDiscardSortChanges={
                  sharedSortChanged && !inheritedReadOnly && hasAccess
                    ? (): void => {
                        dispatch({
                          type: 'ChangeFieldsAction',
                          fields: parseQueryFields(savedQuery.current.fields),
                        });
                        runQuery('regular');
                      }
                    : undefined
                }
              />
            </ReadOnlyContext.Provider>
          </Form>
        </Container.Full>
      </IsQueryBasicContext.Provider>
    </ReadOnlyContext.Provider>
  ) : (
    <QueryBuilderSkeleton />
  );
}
