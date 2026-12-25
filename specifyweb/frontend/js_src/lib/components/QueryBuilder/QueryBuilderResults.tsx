import React from 'react';
import { useNavigate } from 'react-router-dom';

import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { type RA, localized } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { BatchEditFromQuery } from '../BatchEdit';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { SpecifyTable } from '../DataModel/specifyTable';
import type { RecordSet, SpQuery, SpQueryField } from '../DataModel/types';
import { deserializeResource } from '../DataModel/serializers';
import { idFromUrl } from '../DataModel/resource';
import { userInformation } from '../InitialContext/userInformation';
import { Dialog } from '../Molecules/Dialog';
import { formatUrl } from '../Router/queryString';
import { QuerySaveDialog } from './Save';
import { hasPermission, hasToolPermission } from '../Permissions/helpers';
import { mappingPathIsComplete } from '../WbPlanView/helpers';
import { datasetVariants } from '../WbUtils/datasetVariants';
import { MakeRecordSetButton, queryFiltersFitInSavedQuery } from './Components';
import { QueryExportButtons } from './Export';
import type { QueryField } from './helpers';
import type { MainState } from './reducer';
import type { QueryResultRow } from './Results';
import { QueryResultsWrapper } from './ResultsWrapper';
import { emptySelection, type QuerySelection } from './selection';
import { SelectedQueryForms } from './SelectedQueryForms';
import { parseQueryFields } from './helpers';
import { getTableById } from '../DataModel/tables';

export function QueryBuilderResults({
  table,
  enableBulkSelection,
  query,
  queryResource,
  recordSet,
  forceCollection,
  state,
  isReadOnly,
  saveRequired,
  onDiscardSortChanges,
  isCountOnly,
  getQueryFieldRecords,
  selectedRows,
  setSelectedRows,
  selectedIndex,
  setSelectedIndex,
  resultsRef,
  isSplit,
  isHorizontal,
  maximumPrimaryPaneWidth,
  splitViewRef,
  onTriedToSave,
  unsetUnloadProtect,
  onReRun: handleReRun,
  onResults: handleResults,
  onSelected: handleSelected,
  onSortChange: handleSortChange,
}: {
  readonly table: SpecifyTable;
  readonly enableBulkSelection: boolean;
  readonly query: SerializedResource<SpQuery>;
  readonly queryResource: SpecifyResource<SpQuery>;
  readonly recordSet: SpecifyResource<RecordSet> | undefined;
  readonly forceCollection: number | undefined;
  readonly state: MainState;
  readonly isReadOnly: boolean;
  readonly saveRequired: boolean;
  readonly onDiscardSortChanges: (() => void) | undefined;
  readonly isCountOnly: boolean;
  readonly getQueryFieldRecords:
    | (() => RA<SerializedResource<SpQueryField>>)
    | undefined;
  readonly selectedRows: ReadonlySet<number>;
  readonly setSelectedRows: React.Dispatch<
    React.SetStateAction<ReadonlySet<number>>
  >;
  readonly selectedIndex: number;
  readonly setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  readonly resultsRef: React.MutableRefObject<
    RA<QueryResultRow | undefined> | undefined
  >;
  readonly isSplit: boolean;
  readonly isHorizontal: boolean;
  readonly maximumPrimaryPaneWidth: number;
  readonly splitViewRef: React.RefCallback<HTMLDivElement>;
  readonly onTriedToSave: () => void;
  readonly unsetUnloadProtect: () => void;
  readonly onReRun: () => void;
  readonly onResults?: (results: RA<QueryResultRow | undefined>) => void;
  readonly onSelected: (ids: RA<number>) => void;
  readonly onSortChange: (fields: RA<QueryField>) => void;
}): JSX.Element | null {
  const [refreshToken, setRefreshToken] = React.useState(0);
  const [selection, setSelection] =
    React.useState<QuerySelection>(emptySelection);
  const navigate = useNavigate();
  const [copyDraft, setCopyDraft] = React.useState<SpecifyResource<SpQuery>>();
  const [confirmCopy, setConfirmCopy] = React.useState(false);
  function openCopyDraft(): void {
    setCopyDraft(
      deserializeResource({
        ...query,
        fields: getQueryFieldRecords?.() ?? query.fields,
      })
    );
  }
  const requestSaveCopy =
    !isReadOnly &&
    saveRequired &&
    !queryResource.isNew() &&
    idFromUrl(query.specifyUser) !== userInformation.id &&
    hasToolPermission('queryBuilder', 'create')
      ? (): void => {
          onTriedToSave();
          if (!queryFiltersFitInSavedQuery(state.fields)) return;
          if (
            state.fields.some(
              ({ mappingPath }) => !mappingPathIsComplete(mappingPath)
            )
          )
            setConfirmCopy(true);
          else openCopyDraft();
        }
      : undefined;
  const explicitSelection = enableBulkSelection;
  React.useEffect(() => setSelectedIndex(0), [selection, setSelectedIndex]);
  if (!hasPermission('/querybuilder/query', 'execute')) return null;
  const results = (
    <QueryResultsWrapper
      showSelectionControls={enableBulkSelection}
      selection={explicitSelection ? [selection, setSelection] : undefined}
      renderActions={
        explicitSelection
          ? (executedQuery, sourceFields) =>
              executedQuery.selectDistinct ||
              executedQuery.smushed ||
              executedQuery.countOnly
                ? undefined
                : {
                    createRecordSet:
                      !isReadOnly &&
                      hasPermission(
                        '/querybuilder/query',
                        'create_recordset'
                      ) ? (
                        <MakeRecordSetButton
                          baseTableName={
                            getTableById(executedQuery.contextTableId).name
                          }
                          fields={parseQueryFields(executedQuery.fields)}
                          getQueryFieldRecords={undefined}
                          queryResource={queryResource}
                          sourceRecordSetId={recordSet?.id}
                          selectedQuery={{ query: executedQuery, selection }}
                        />
                      ) : undefined,
                    extraButtons: (
                      <>
                        {datasetVariants.batchEdit.canCreate() && (
                          <BatchEditFromQuery
                            baseTableName={
                              getTableById(executedQuery.contextTableId).name
                            }
                            fields={sourceFields}
                            query={queryResource}
                            querySnapshot={executedQuery}
                            onDiscardSortChanges={onDiscardSortChanges}
                            onSaveQueryCopy={requestSaveCopy}
                            recordSetId={recordSet?.id}
                            saveRequired={saveRequired}
                          />
                        )}
                        {!isCountOnly && (
                          <QueryExportButtons
                            baseTableName={
                              getTableById(executedQuery.contextTableId).name
                            }
                            fields={parseQueryFields(executedQuery.fields)}
                            getQueryFieldRecords={undefined}
                            queryResource={queryResource}
                            recordSetId={recordSet?.id}
                            results={resultsRef}
                            selectedRows={selectedRows}
                            selectedQuery={{
                              query: executedQuery,
                              selection,
                            }}
                          />
                        )}
                      </>
                    ),
                  }
          : undefined
      }
      createRecordSet={
        !isReadOnly &&
        hasPermission('/querybuilder/query', 'create_recordset') &&
        !queryResource.get('selectDistinct') ? (
          <MakeRecordSetButton
            baseTableName={state.baseTableName}
            fields={state.fields}
            getQueryFieldRecords={getQueryFieldRecords}
            queryResource={queryResource}
            sourceRecordSetId={recordSet?.id}
          />
        ) : undefined
      }
      extraButtons={
        <>
          {datasetVariants.batchEdit.canCreate() && (
            <BatchEditFromQuery
              baseTableName={state.baseTableName}
              fields={state.fields}
              query={queryResource}
              onDiscardSortChanges={onDiscardSortChanges}
              onSaveQueryCopy={requestSaveCopy}
              recordSetId={recordSet?.id}
              saveRequired={saveRequired}
            />
          )}
          {isCountOnly ? undefined : (
            <QueryExportButtons
              baseTableName={state.baseTableName}
              fields={state.fields}
              getQueryFieldRecords={getQueryFieldRecords}
              queryResource={queryResource}
              recordSetId={recordSet?.id}
              results={resultsRef}
              selectedRows={selectedRows}
            />
          )}
        </>
      }
      fields={state.fields}
      forceCollection={forceCollection}
      countOnly={isCountOnly}
      queryOptions={query}
      queryResource={queryResource}
      queryRunCount={state.queryRunCount}
      refreshToken={refreshToken}
      recordSetId={recordSet?.id}
      resultsRef={resultsRef}
      selectedRows={[selectedRows, setSelectedRows]}
      isSplit={isSplit}
      splitContainerRef={splitViewRef}
      splitHorizontal={isHorizontal}
      splitPrimaryPaneMaxWidth={`${maximumPrimaryPaneWidth}px`}
      renderSplitPane={({
        results,
        selectedRows: resultSelection,
        totalCount,
        onFetchMore,
        onDelete,
        selectedQuery,
        selectedCount,
      }) => (
        <>
          {!isCountOnly &&
          (selectedQuery !== undefined || query.selectDistinct !== true) ? (
            <SelectedQueryForms
              inline
              {...(selectedQuery === undefined
                ? {
                    results,
                    selectedRows: resultSelection,
                    totalCount,
                    onFetchMore,
                  }
                : { selectedQuery, selectedCount })}
              selectedIndex={selectedIndex}
              table={
                selectedQuery === undefined
                  ? table
                  : getTableById(selectedQuery.query.contextTableId)
              }
              title={localized(query.name)}
              onSlide={setSelectedIndex}
              onClose={(): void => {
                setSelectedRows(new Set());
                if (explicitSelection) setSelection(emptySelection());
                setSelectedIndex(0);
              }}
              onDelete={onDelete}
              onSaved={(): void => setRefreshToken((token) => token + 1)}
            />
          ) : null}
        </>
      )}
      table={table}
      onReRun={handleReRun}
      onResults={handleResults}
      onSelected={handleSelected}
      onSortChange={handleSortChange}
    />
  );
  return (
    <>
      {results}
      {confirmCopy && (
        <Dialog
          header={queryText.queryDeleteIncomplete()}
          buttons={
            <>
              <Button.Warning
                onClick={(): void => {
                  setConfirmCopy(false);
                  openCopyDraft();
                }}
              >
                {commonText.remove()}
              </Button.Warning>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            </>
          }
          onClose={(): void => setConfirmCopy(false)}
        >
          {queryText.queryDeleteIncompleteDescription()}
        </Dialog>
      )}
      {copyDraft !== undefined && (
        <QuerySaveDialog
          isSaveAs
          query={copyDraft}
          onClose={(): void => setCopyDraft(undefined)}
          onSaved={(id): void => {
            setCopyDraft(undefined);
            unsetUnloadProtect();
            navigate(
              formatUrl(
                `/specify/query/${id}/`,
                recordSet === undefined ? {} : { recordSetId: recordSet.id }
              )
            );
          }}
        />
      )}
    </>
  );
}
