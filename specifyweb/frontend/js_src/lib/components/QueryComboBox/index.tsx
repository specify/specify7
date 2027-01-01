import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';
import type { State } from 'typesafe-reducer';

import { useAsyncState } from '../../hooks/useAsyncState';
import { useResourceValue } from '../../hooks/useResourceValue';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { userText } from '../../localization/user';
import { f } from '../../utils/functools';
import { getValidationAttributes } from '../../utils/parser/definitions';
import type { RA } from '../../utils/types';
import { filterArray, localized } from '../../utils/types';
import { DataEntry } from '../Atoms/DataEntry';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { backboneFieldSeparator, toTable } from '../DataModel/helpers';
import type { AnySchema, SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import {
  fetchResource,
  getResourceApiUrl,
  idFromUrl,
  resourceOn,
} from '../DataModel/resource';
import { serializeResource } from '../DataModel/serializers';
import type { Relationship } from '../DataModel/specifyField';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import type {
  CollectionObject,
  CollectionObjectType,
  SpQuery,
} from '../DataModel/types';
import { format, naiveFormatter } from '../Formatters/formatters';
import type { FormType } from '../FormParse';
import { ResourceView, RESTRICT_ADDING } from '../Forms/ResourceView';
import { SubViewContext } from '../Forms/SubView';
import { isTreeTable } from '../InitialContext/treeRanks';
import { userInformation } from '../InitialContext/userInformation';
import type { AutoCompleteItem } from '../Molecules/AutoComplete';
import { AutoComplete } from '../Molecules/AutoComplete';
import { Dialog } from '../Molecules/Dialog';
import { titlePosition } from '../Molecules/Tooltips';
import { hasTablePermission } from '../Permissions/helpers';
import { userPreferences } from '../Preferences/userPreferences';
import { runQuery } from '../QueryBuilder/ResultsWrapper';
import type { QueryComboBoxFilter } from '../SearchDialog';
import { SearchDialog } from '../SearchDialog';
import {
  hostTaxonLabel,
  queryCbxExtendedSearch,
} from '../SearchDialog/helpers';
import { QUERY_COMBO_BOX_PAGE_SIZE } from './constants';
import {
  deduplicateQueryComboBoxResults,
  getQueryComboBoxConditions,
  getRelatedCollectionId,
  makeComboBoxQuery,
  pendingValueToResource,
  scopeNewResourceToCollection,
  useQueryComboBoxDefaults,
} from './helpers';
import type { TypeSearch } from './spec';
import { useCollectionRelationships } from './useCollectionRelationships';
import { TreeDefinitionContext, useTreeData } from './useTreeData';
import { useTypeSearch } from './useTypeSearch';

/*
 * REFACTOR: split this component
 * TEST: add tests for this
 */
export function QueryComboBox({
  id,
  resource,
  field,
  formType,
  isRequired,
  hasCloneButton = false,
  hasNewButton = true,
  hasSearchButton = true,
  hasEditButton = true,
  hasViewButton = false,
  typeSearch: initialTypeSearch,
  forceCollection,
  hostTaxonRelationship,
  searchView,
  defaultRecord,
  relatedTable: initialRelatedTable,
  onSavingNewRecord: handleSavingNewRecord,
}: {
  readonly id: string | undefined;
  readonly resource: SpecifyResource<AnySchema> | undefined;
  readonly field: Relationship;
  readonly formType: FormType;
  readonly isRequired: boolean;
  readonly hasCloneButton?: boolean;
  readonly hasNewButton?: boolean;
  readonly hasSearchButton?: boolean;
  readonly hasEditButton?: boolean;
  readonly hasViewButton?: boolean;
  readonly typeSearch: TypeSearch | string | undefined;
  readonly forceCollection: number | undefined;
  readonly hostTaxonRelationship?: number | undefined;
  readonly searchView?: string;
  readonly defaultRecord?: string | undefined;
  readonly relatedTable?: SpecifyTable | undefined;
  readonly onSavingNewRecord?:
    | ((resource: SpecifyResource<AnySchema>) => void)
    | undefined;
}): JSX.Element {
  React.useEffect(() => {
    useQueryComboBoxDefaults({ resource, field, defaultRecord });
  }, [resource, field, defaultRecord]);

  const treeData = useTreeData(resource, field);
  const collectionRelationships = useCollectionRelationships(resource);
  const typeSearch = useTypeSearch(
    initialTypeSearch,
    field,
    initialRelatedTable
  );

  const isLoaded =
    treeData !== undefined &&
    collectionRelationships !== undefined &&
    typeSearch !== undefined;
  const { value, updateValue, validationRef, inputRef, parser, setValidation } =
    useResourceValue(resource, field, undefined);

  /**
   * When resource is saved, a new instance of dependent resources is created.
   * useResourceValue is listening for that change event, but it only works
   * with resource URL, not resource object itself. Since the URL of a related
   * resource does not change on save, QueryComboBox is left displaying a stale
   * resource.
   * REFACTOR: get rid of the need for this
   */
  const [version, setVersion] = React.useState(0);
  React.useEffect(
    () =>
      resource === undefined
        ? undefined
        : resourceOn(
            resource,
            'saved',
            () => setVersion((version) => version + 1),
            false
          ),
    [resource]
  );

  /*
   * Stores the formatted resource returned by the query from the back-end
   * If back-end query hasn't been executed yet (i.e, because the form has
   * just been opened), the resource would be fetched and formatted separately
   */
  const formattedRef = React.useRef<
    { readonly value: string; readonly formatted: LocalizedString } | undefined
  >(undefined);
  /*
   * REFACTOR: split this into two states to improve performance
   *   (so that places that just need resource don't have to wait on formatting)
   */
  const [formatted] = useAsyncState<{
    readonly label: LocalizedString;
    readonly resource: SpecifyResource<AnySchema> | undefined;
  }>(
    React.useCallback(async () => {
      if (hostTaxonRelationship !== undefined) {
        const id = typeof value === 'string' ? idFromUrl(value) : undefined;
        const cached = formattedRef.current;
        if (id === undefined)
          return { label: localized(''), resource: undefined };
        if (cached !== undefined && cached.value === value)
          return { label: cached.formatted, resource: undefined };
        const [taxon] = await queryCbxExtendedSearch(
          new tables.Taxon.Resource({ id }, { noBusinessRules: true }),
          forceCollection,
          { hostTaxonRelationship }
        );
        return {
          label: taxon === undefined ? localized('') : hostTaxonLabel(taxon),
          resource: undefined,
        };
      }
      return typeof resource === 'object' &&
        (hasTablePermission(field.relatedTable.name, 'read') ||
          /*
           * If related resource is already provided, can display it
           * Even if don't have read permission (i.e, Agent for current
           * User)
           */
          field.isDependent())
        ? resource
            .rgetPromise<string, AnySchema>(field.name, true, false)
            .then(async (resource) => {
              setValidation([]);
              if (resource === undefined || resource === null) {
                return {
                  label: localized(''),
                  resource: undefined,
                };
              } else {
                const formatted =
                  value === formattedRef.current?.value &&
                  typeof formattedRef.current === 'object'
                    ? await Promise.resolve(formattedRef.current.formatted)
                    : await format(
                        resource,
                        typeof typeSearch === 'object'
                          ? typeSearch.formatter
                          : undefined,
                        true
                      );

                return {
                  label:
                    formatted ??
                    naiveFormatter(field.relatedTable.label, resource.id),
                  resource,
                };
              }
            })
            .catch((_) => {
              setValidation([formsText.invalidValue()]);
              return {
                label: localized(''),
                resource: undefined,
              };
            })
        : { label: userText.noPermission(), resource: undefined };
    }, [
      version,
      value,
      resource,
      field,
      typeSearch,
      forceCollection,
      hostTaxonRelationship,
    ]),
    false
  );

  const [state, setState] = React.useState<
    | State<
        'AddResourceState',
        { readonly resource: SpecifyResource<AnySchema> }
      >
    | State<
        'SearchState',
        {
          readonly extraConditions: RA<QueryComboBoxFilter<AnySchema>>;
        }
      >
    | State<'AccessDeniedState', { readonly collectionName: string }>
    | State<'MainState'>
    | State<'ViewResourceState', { readonly isReadOnly: boolean }>
  >({ type: 'MainState' });

  const relatedCollectionId =
    typeof collectionRelationships === 'object' && typeof resource === 'object'
      ? getRelatedCollectionId(collectionRelationships, resource, field.name)
      : undefined;
  const targetCollectionId = forceCollection ?? relatedCollectionId;

  const loading = React.useContext(LoadingContext);
  const handleOpenRelated = (isReadOnly: boolean): void =>
    state.type === 'ViewResourceState' || state.type === 'AccessDeniedState'
      ? setState({ type: 'MainState' })
      : typeof relatedCollectionId === 'number' &&
          !userInformation.availableCollections.some(
            ({ id }) => id === relatedCollectionId
          )
        ? loading(
            fetchResource('Collection', relatedCollectionId).then(
              (collection) =>
                setState({
                  type: 'AccessDeniedState',
                  collectionName: collection?.collectionName ?? '',
                })
            )
          )
        : setState({ type: 'ViewResourceState', isReadOnly });

  const subViewRelationship = React.useContext(SubViewContext)?.relationship;
  const pendingValueRef = React.useRef('');

  const relatedTable =
    (typeof typeSearch === 'object' ? typeSearch?.table : undefined) ??
    field.relatedTable;

  const createPendingResource = React.useCallback(
    async () =>
      scopeNewResourceToCollection(
        pendingValueToResource(field, typeSearch, pendingValueRef.current),
        targetCollectionId
      ),
    [field, typeSearch, targetCollectionId]
  );

  // Used to fetch again tree def if the component type changes
  const componentType =
    resource?.specifyTable === tables.Component ? resource?.get('type') : null;

  const [fetchedTreeDefinition] = useAsyncState(
    React.useCallback(async () => {
      if (resource?.specifyTable === tables.Determination) {
        return resource.collection?.related?.specifyTable ===
          tables.CollectionObject
          ? (resource.collection?.related as SpecifyResource<CollectionObject>)
              .rgetPromise('collectionObjectType')
              .then(
                (
                  collectionObjectType:
                    | SpecifyResource<CollectionObjectType>
                    | undefined
                ) => collectionObjectType?.get('taxonTreeDef')
              )
          : undefined;
      } else if (resource?.specifyTable === tables.Component) {
        const typeResource = await toTable(resource, 'Component')?.rgetPromise(
          'type'
        );
        if (typeResource === undefined || typeResource === null) {
          console.warn('Could not scope Component -> name without type', {
            component: resource,
          });
          return undefined;
        }
        return typeResource.get('taxonTreeDef');
      } else if (resource?.specifyTable === tables.Taxon) {
        const definition = resource.get('definition');
        const parentDefinition = (
          resource?.independentResources?.parent as SpecifyResource<AnySchema>
        )?.get?.('definition');
        return definition || parentDefinition;
      }
      return undefined;
    }, [
      resource,
      resource?.collection?.related?.get('collectionObjectType'),
      componentType,
    ]),
    false
  );

  // Tree Definition passed by a parent QCBX in the component tree
  const parentTreeDefinition = React.useContext(TreeDefinitionContext);
  const treeDefinition =
    field.name === 'hostTaxon'
      ? undefined
      : (fetchedTreeDefinition ?? parentTreeDefinition);

  // Pagination state for batch-on-scroll loading
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const loadingMoreRef = React.useRef<
    RA<SerializedResource<SpQuery>> | undefined
  >(undefined);
  const paginationRef = React.useRef({
    hasMore: true,
    value: '',
    offset: 0,
    queries: [] as RA<SerializedResource<SpQuery>>,
  });

  const makeQueries = React.useCallback(
    (value: string): RA<SerializedResource<SpQuery>> =>
      typeof typeSearch === 'object' && typeof resource === 'object'
        ? typeSearch.searchFields
            .map((fields) =>
              makeComboBoxQuery({
                fieldName: fields
                  .map(({ name }) => name)
                  .join(backboneFieldSeparator),
                value,
                isTreeTable: isTreeTable(field.relatedTable.name),
                typeSearch,
                specialConditions: getQueryComboBoxConditions({
                  resource,
                  fieldName: fields
                    .map(({ name }) => name)
                    .join(backboneFieldSeparator),
                  collectionRelationships:
                    typeof collectionRelationships === 'object'
                      ? collectionRelationships
                      : undefined,
                  treeData: typeof treeData === 'object' ? treeData : undefined,
                  relatedTable,
                  subViewRelationship,
                  treeDefinition,
                  typeSearchName: typeSearch.name,
                }),
              })
            )
            .map(serializeResource)
            .map((query) => ({
              ...query,
              fields: query.fields.map((queryField, index) => ({
                ...queryField,
                position: index,
              })),
            }))
        : [],
    [
      field,
      typeSearch,
      relatedTable,
      subViewRelationship,
      collectionRelationships,
      resource,
      treeData,
      treeDefinition,
    ]
  );

  const rowsToItems = React.useCallback(
    (
      responses: RA<RA<readonly [id: number, label: LocalizedString]>>
    ): RA<AutoCompleteItem<string>> =>
      deduplicateQueryComboBoxResults(responses).map(([id, label]) => ({
        data: getResourceApiUrl(
          field.isRelationship
            ? field.relatedTable.name
            : resource!.specifyTable.name,
          id
        ),
        label,
      })),
    [field, resource]
  );

  const runPage = React.useCallback(
    async (offset: number) => {
      if (hostTaxonRelationship !== undefined) {
        const contains =
          userPreferences.get(
            'form',
            'queryComboBox',
            'treeSearchAlgorithm'
          ) === 'contains';
        const template = new tables.Taxon.Resource(
          {
            fullName: `"${contains ? '*' : ''}${paginationRef.current.value}*"`,
          },
          { noBusinessRules: true }
        );
        const taxa = await queryCbxExtendedSearch(template, forceCollection, {
          hostTaxonRelationship,
          offset,
          limit: QUERY_COMBO_BOX_PAGE_SIZE,
        });
        return [
          taxa.map((taxon) => [taxon.id, hostTaxonLabel(taxon)] as const),
        ];
      }
      return Promise.all(
        paginationRef.current.queries.map(async (query) =>
          runQuery<readonly [id: number, label: LocalizedString]>(query, {
            collectionId: forceCollection ?? relatedCollectionId,
            limit: QUERY_COMBO_BOX_PAGE_SIZE,
            offset,
          })
        )
      );
    },
    [forceCollection, relatedCollectionId, hostTaxonRelationship]
  );

  // FEATURE: use main table field if type search is not defined
  const fetchSource = React.useCallback(
    async (value: string): Promise<RA<AutoCompleteItem<string>>> => {
      if (
        !isLoaded ||
        typeof typeSearch !== 'object' ||
        typeof resource !== 'object'
      )
        return [];

      // Reset pagination on new search
      setExtraItems([]);
      loadingMoreRef.current = undefined;
      setIsLoadingMore(false);
      const queries =
        hostTaxonRelationship === undefined ? makeQueries(value) : [];
      const state = { hasMore: true, offset: 0, queries, value };
      paginationRef.current = state;

      const responses = await runPage(0);
      if (paginationRef.current !== state) return [];

      const items = rowsToItems(responses);
      state.offset = QUERY_COMBO_BOX_PAGE_SIZE;
      state.hasMore = responses.some(
        (r) => r.length >= QUERY_COMBO_BOX_PAGE_SIZE
      );
      return items;
    },
    [
      isLoaded,
      typeSearch,
      resource,
      makeQueries,
      rowsToItems,
      runPage,
      hostTaxonRelationship,
    ]
  );

  const handleScrollEnd = React.useCallback((): void => {
    if (!paginationRef.current.hasMore || loadingMoreRef.current !== undefined)
      return;

    const queries = paginationRef.current.queries;
    const offset = paginationRef.current.offset;
    loadingMoreRef.current = queries;

    setIsLoadingMore(true);
    void runPage(offset)
      .then((responses) => {
        if (
          paginationRef.current.queries !== queries ||
          loadingMoreRef.current !== queries
        )
          return undefined;
        const newItems = rowsToItems(responses);
        paginationRef.current.offset += QUERY_COMBO_BOX_PAGE_SIZE;
        paginationRef.current.hasMore = responses.some(
          (r) => r.length >= QUERY_COMBO_BOX_PAGE_SIZE
        );
        return newItems;
      })
      .then((newItems) => {
        if (newItems === undefined || loadingMoreRef.current !== queries)
          return;
        loadingMoreRef.current = undefined;
        setIsLoadingMore(false);
        setExtraItems((prev) => [...prev, ...newItems]);
      })
      .catch(() => {
        if (loadingMoreRef.current === queries) {
          loadingMoreRef.current = undefined;
          setIsLoadingMore(false);
        }
      });
  }, [rowsToItems, runPage]);

  // Extra items appended via scroll pagination
  const [extraItems, setExtraItems] = React.useState<
    RA<AutoCompleteItem<string>>
  >([]);

  const canAdd =
    hostTaxonRelationship === undefined &&
    !RESTRICT_ADDING.has(field.relatedTable.name) &&
    hasTablePermission(field.relatedTable.name, 'create', targetCollectionId);

  const isReadOnly = React.useContext(ReadOnlyContext);

  const viewButton = hostTaxonRelationship === undefined && (
    <DataEntry.View
      aria-pressed={state.type === 'ViewResourceState'}
      className="ml-1"
      disabled={
        formatted?.resource === undefined ||
        collectionRelationships === undefined
      }
      onClick={(): void => handleOpenRelated(true)}
    />
  );

  return (
    <div className="flex w-full min-w-[theme(spacing.40)] items-center sm:min-w-[unset]">
      <TreeDefinitionContext.Provider value={treeDefinition}>
        <AutoComplete<string>
          delay={isTreeTable(field.relatedTable.name) ? 500 : undefined}
          disabled={
            !isLoaded ||
            isReadOnly ||
            typeSearch === undefined ||
            /**
             * Don't disable the input if it is currently focused
             * Fixes https://github.com/specify/specify7/issues/2142
             */
            (formatted === undefined &&
              document.activeElement !== inputRef.current)
          }
          filterItems={false}
          forwardRef={validationRef}
          inputProps={{
            'aria-label': field.label,
            id,
            required: isRequired,
            title:
              (typeof typeSearch === 'object' ? typeSearch.title : undefined) ??
              field.label,
            ...getValidationAttributes(parser),
            type: 'text',
            [titlePosition]: 'top',
          }}
          extraItems={extraItems}
          isLoadingMore={isLoadingMore}
          pendingValueRef={pendingValueRef}
          source={fetchSource}
          value={
            formatted?.label ??
            formattedRef.current?.formatted ??
            commonText.loading()
          }
          onChange={({ data, label }): void => {
            formattedRef.current = {
              value: data,
              formatted: localized(label.toString()),
            };
            updateValue(data);
          }}
          onCleared={(): void => updateValue('')}
          onScrollEnd={handleScrollEnd}
          onNewValue={
            formType !== 'formTable' && canAdd
              ? (): void =>
                  state.type === 'AddResourceState'
                    ? setState({ type: 'MainState' })
                    : loading(
                        createPendingResource().then((pendingResource) =>
                          setState({
                            type: 'AddResourceState',
                            resource: pendingResource,
                          })
                        )
                      )
              : undefined
          }
        />
        <span className="contents print:hidden">
          {formType === 'formTable' ? undefined : isReadOnly ? (
            formatted?.resource === undefined ||
            hasTablePermission(formatted.resource.specifyTable.name, 'read') ? (
              viewButton
            ) : undefined
          ) : (
            <>
              {hasEditButton && (
                <DataEntry.Edit
                  aria-pressed={state.type === 'ViewResourceState'}
                  disabled={
                    formatted?.resource === undefined ||
                    collectionRelationships === undefined
                  }
                  onClick={(): void => handleOpenRelated(false)}
                />
              )}
              {canAdd && hasNewButton ? (
                <DataEntry.Add
                  aria-pressed={state.type === 'AddResourceState'}
                  enableShortcut={false}
                  onClick={(): void =>
                    state.type === 'AddResourceState'
                      ? setState({ type: 'MainState' })
                      : loading(
                          createPendingResource().then((pendingResource) =>
                            setState({
                              type: 'AddResourceState',
                              resource: pendingResource,
                            })
                          )
                        )
                  }
                />
              ) : undefined}
              {hasCloneButton && (
                <DataEntry.Clone
                  disabled={formatted?.resource === undefined}
                  onClick={(): void =>
                    state.type === 'AddResourceState'
                      ? setState({ type: 'MainState' })
                      : loading(
                          formatted!.resource!.clone(true).then((resource) =>
                            setState({
                              type: 'AddResourceState',
                              resource,
                            })
                          )
                        )
                  }
                />
              )}
              {hasSearchButton && !field.isDependent() && (
                <DataEntry.Search
                  aria-pressed={state.type === 'SearchState'}
                  onClick={
                    isLoaded && typeof resource === 'object'
                      ? (): void =>
                          setState({
                            type: 'SearchState',
                            extraConditions: filterArray(
                              getQueryComboBoxConditions({
                                resource,
                                fieldName: field.name,
                                collectionRelationships:
                                  typeof collectionRelationships === 'object'
                                    ? collectionRelationships
                                    : undefined,
                                treeData:
                                  typeof treeData === 'object'
                                    ? treeData
                                    : undefined,
                                relatedTable,
                                subViewRelationship,
                                treeDefinition,
                                typeSearchName:
                                  typeof typeSearch === 'object'
                                    ? typeSearch.name
                                    : undefined,
                              })
                                .map(serializeResource)
                                .map(({ fieldName, startValue }) =>
                                  fieldName === 'rankId'
                                    ? {
                                        field: 'rankId',
                                        isRelationship: false,
                                        isNot: false,
                                        operation: 'less',
                                        value: startValue,
                                      }
                                    : fieldName === 'nodeNumber'
                                      ? {
                                          field: 'nodeNumber',
                                          isRelationship: false,
                                          operation: 'between',
                                          isNot: true,
                                          value: startValue,
                                        }
                                      : fieldName === 'collectionRelTypeId'
                                        ? {
                                            field: 'id',
                                            isRelationship: false,
                                            operation: 'in',
                                            isNot: false,
                                            value: startValue,
                                          }
                                        : fieldName === 'taxonTreeDefId' ||
                                            fieldName === 'definitionId'
                                          ? {
                                              field: 'definition',
                                              queryBuilderFieldPath: [
                                                'definition',
                                                'id',
                                              ],
                                              isRelationship: true,
                                              operation: 'in',
                                              isNot: false,
                                              value: startValue,
                                            }
                                          : fieldName === 'isBioStrat'
                                            ? {
                                                field: 'isBioStrat',
                                                isRelationship: false,
                                                operation: 'in',
                                                isNot: false,
                                                value: '1',
                                              }
                                            : f.error(
                                                `extended filter not created`,
                                                {
                                                  fieldName,
                                                  startValue,
                                                }
                                              )
                                )
                            ),
                          })
                      : undefined
                  }
                />
              )}
              {hasViewButton && hasTablePermission(relatedTable.name, 'read')
                ? viewButton
                : undefined}
            </>
          )}
        </span>
        {state.type === 'AccessDeniedState' && (
          <Dialog
            buttons={commonText.close()}
            header={userText.collectionAccessDenied()}
            onClose={(): void => setState({ type: 'MainState' })}
          >
            {userText.collectionAccessDeniedDescription({
              collectionName: state.collectionName,
            })}
          </Dialog>
        )}
        {typeof formatted?.resource === 'object' &&
        state.type === 'ViewResourceState' ? (
          <ReadOnlyContext.Provider value={state.isReadOnly}>
            <ResourceView
              dialog="nonModal"
              isDependent={field.isDependent()}
              isSubForm={false}
              resource={formatted.resource}
              onAdd={undefined}
              onClose={(): void => {
                setState({ type: 'MainState' });
              }}
              onDeleted={(): void => {
                resource?.set(field.name, null as never);
                setState({ type: 'MainState' });
              }}
              onSaved={undefined}
              onSaving={
                field.isDependent()
                  ? f.never
                  : (): void => setState({ type: 'MainState' })
              }
            />
          </ReadOnlyContext.Provider>
        ) : state.type === 'AddResourceState' ? (
          <ResourceView
            dialog="nonModal"
            isDependent={false}
            isSubForm={false}
            resource={state.resource}
            onAdd={undefined}
            onClose={(): void => setState({ type: 'MainState' })}
            onDeleted={undefined}
            onSaved={(): void => {
              resource?.set(field.name, state.resource as never);
              setState({ type: 'MainState' });
            }}
            onSaving={(unsetUnloadProtect): false | void => {
              handleSavingNewRecord?.(state.resource);
              if (field.isDependent()) {
                resource?.set(field.name, state.resource as never);
                setState({ type: 'MainState' });
                unsetUnloadProtect();
                return false;
              }
              return undefined;
            }}
          />
        ) : undefined}
        {state.type === 'SearchState' ? (
          <SearchDialog
            extraFilters={state.extraConditions}
            forceCollection={targetCollectionId}
            hostTaxonRelationship={hostTaxonRelationship}
            multiple={false}
            searchView={searchView}
            table={relatedTable}
            onClose={(): void => setState({ type: 'MainState' })}
            onSelected={([selectedResource]): void =>
              // @ts-expect-error Need to refactor this to use generics
              void resource.set(field.name, selectedResource)
            }
          />
        ) : undefined}
      </TreeDefinitionContext.Provider>
    </div>
  );
}
