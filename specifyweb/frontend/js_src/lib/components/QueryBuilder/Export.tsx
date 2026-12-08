import React from 'react';

import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { ping } from '../../utils/ajax/ping';
import type { RA } from '../../utils/types';
import { filterArray } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { genericTables } from '../DataModel/tables';
import type { SpQuery, SpQueryField, Tables } from '../DataModel/types';
import { softFail } from '../Errors/Crash';
import { Dialog } from '../Molecules/Dialog';
import { hasPermission } from '../Permissions/helpers';
import { userPreferences } from '../Preferences/userPreferences';
import { mappingPathIsComplete } from '../WbPlanView/helpers';
import { generateMappingPathPreview } from '../WbPlanView/mappingPreview';
import { downloadDataSet } from '../WorkBench/helpers';
import { QueryButton } from './Components';
import type { QueryField } from './helpers';
import { hasLocalityColumns, unParseQueryFields } from './helpers';
import type { QueryResultRow } from './Results';
import { isResultRowSelected } from './Results';
import { dialogIcons } from '../Atoms/Icons';
import type { SelectedQuery } from './selection';
import { isSelectionEmpty, selectionPayload } from './selection';
import { parseQueryFields } from './helpers';

export function QueryExportButtons({
  baseTableName,
  fields,
  queryResource,
  getQueryFieldRecords,
  recordSetId,
  results,
  selectedRows,
  selectedQuery,
}: {
  readonly baseTableName: keyof Tables;
  readonly fields: RA<QueryField>;
  readonly queryResource: SpecifyResource<SpQuery>;
  readonly getQueryFieldRecords:
    | (() => RA<SerializedResource<SpQueryField>>)
    | undefined;
  readonly recordSetId: number | undefined;
  readonly results: React.MutableRefObject<
    RA<QueryResultRow | undefined> | undefined
  >;
  readonly selectedRows: ReadonlySet<number>;
  readonly selectedQuery?: SelectedQuery;
}): JSX.Element {
  const showConfirmation = (): boolean =>
    fields.some(({ mappingPath }) => !mappingPathIsComplete(mappingPath));

  const [state, setState] = React.useState<
    'creating' | 'warning' | 'duplicateWarning' | undefined
  >(undefined);

  const hasDuplicateRecordIds = (): boolean => {
    const seenIds = new Set<number | string>();
    return (
      results.current?.some((row) => {
        if (row === undefined) return false;
        const id = row[0];
        if (id === undefined || id === null) return false;
        if (seenIds.has(id)) return true;
        seenIds.add(id);
        return false;
      }) ?? false
    );
  };

  function doQueryExport(
    url: string,
    delimiter: string | undefined,
    bom: boolean | undefined,
    selectedRows: ReadonlySet<number> | undefined
  ): void {
    if (
      selectedQuery === undefined &&
      typeof getQueryFieldRecords === 'function'
    )
      queryResource.set('fields', getQueryFieldRecords());
    const exportFields =
      selectedQuery === undefined
        ? fields
        : parseQueryFields(selectedQuery.query.fields).filter(
            ({ id }) => id !== -1
          );
    const serialized =
      selectedQuery === undefined
        ? queryResource.toJSON()
        : {
            ...selectedQuery.query,
            fields: unParseQueryFields(baseTableName, exportFields),
          };
    setState('creating');
    void ping(url, {
      method: 'POST',
      body: keysToLowerCase({
        ...serialized,
        captions: exportFields
          .filter(({ isDisplay }) => isDisplay)
          .map(({ mappingPath }) =>
            generateMappingPathPreview(baseTableName, mappingPath)
          ),
        recordSetId:
          selectedQuery === undefined
            ? recordSetId
            : selectedQuery.query.recordSetId,
        selection:
          selectedQuery === undefined
            ? undefined
            : selectionPayload(selectedQuery.selection),
        selectedRows:
          selectedQuery !== undefined || selectedRows === undefined
            ? undefined
            : Array.from(selectedRows),
        delimiter,
        bom,
      }),
      errorMode: 'dismissible',
    });
  }

  const [separator] = userPreferences.use(
    'queryBuilder',
    'behavior',
    'exportFileDelimiter'
  );

  const [utf8Bom] = userPreferences.use(
    'queryBuilder',
    'behavior',
    'exportCsvUtf8Bom'
  );

  /*
   *Exports only the loaded rows that the user selected. In distinct mode,
   *rows are matched by the IDs of the records aggregated into them.
   */

  async function exportCsvSelected(): Promise<void> {
    const name = `${
      queryResource.isNew()
        ? `${queryText.newQueryName()} ${genericTables[baseTableName].label}`
        : queryResource.get('name')
    } - ${new Date().toDateString()}.csv`;

    const selectedResults = results?.current?.map((row) =>
      row !== undefined && isResultRowSelected(row, selectedRows)
        ? row?.slice(1).map((cell) => cell?.toString() ?? '')
        : undefined
    );

    if (selectedResults === undefined) return undefined;

    const filteredResults = filterArray(selectedResults);

    const columnsName = fields
      .filter((field) => field.isDisplay)
      .map((field) =>
        generateMappingPathPreview(baseTableName, field.mappingPath)
      );

    return downloadDataSet(
      name,
      filteredResults,
      columnsName,
      separator,
      utf8Bom
    );
  }

  const containsResults = results.current?.some((row) => row !== undefined);

  const canUseKml =
    (baseTableName === 'Locality' ||
      fields.some(({ mappingPath }) => mappingPath.includes('locality'))) &&
    containsResults &&
    hasPermission('/querybuilder/query', 'export_kml');

  return (
    <>
      {state === 'creating' ? (
        <Dialog
          buttons={commonText.close()}
          header={queryText.queryExportStarted()}
          onClose={(): void => setState(undefined)}
        >
          {queryText.queryExportStartedDescription()}
        </Dialog>
      ) : state === 'warning' ? (
        <Dialog
          buttons={commonText.close()}
          header={queryText.missingCoordinatesForKml()}
          onClose={(): void => setState(undefined)}
        >
          {queryText.missingCoordinatesForKmlDescription()}
        </Dialog>
      ) : state === 'duplicateWarning' ? (
        <Dialog
          icon={dialogIcons.warning}
          buttons={commonText.close()}
          header={queryText.webPortalExportDuplicateRecordIds()}
          onClose={(): void => setState(undefined)}
        >
          {queryText.webPortalExportDuplicateRecordIdsDescription()}
          <br />
          {queryText.webPortalExportDuplicateHint()}
        </Dialog>
      ) : undefined}
      {containsResults &&
        hasPermission('/querybuilder/query', 'export_csv') && (
          <QueryButton
            disabled={
              fields.length === 0 ||
              (selectedQuery !== undefined &&
                isSelectionEmpty(selectedQuery.selection))
            }
            showConfirmation={showConfirmation}
            onClick={(): void => {
              selectedQuery !== undefined || selectedRows.size === 0
                ? doQueryExport(
                    '/stored_query/exportcsv/',
                    separator,
                    utf8Bom,
                    undefined
                  )
                : exportCsvSelected().catch(softFail);
            }}
          >
            {queryText.createCsv()}
          </QueryButton>
        )}
      {canUseKml && (
        <QueryButton
          disabled={
            fields.length === 0 ||
            (selectedQuery !== undefined &&
              isSelectionEmpty(selectedQuery.selection))
          }
          showConfirmation={showConfirmation}
          onClick={(): void =>
            hasLocalityColumns(fields)
              ? doQueryExport(
                  '/stored_query/exportkml/',
                  undefined,
                  undefined,
                  selectedRows.size === 0 ? undefined : selectedRows
                )
              : setState('warning')
          }
        >
          {queryText.createKml()}
        </QueryButton>
      )}
      {containsResults &&
        hasPermission('/querybuilder/query', 'export_to_web_portal') && (
          <QueryButton
            disabled={
              fields.length === 0 ||
              (selectedQuery !== undefined &&
                isSelectionEmpty(selectedQuery.selection))
            }
            showConfirmation={showConfirmation}
            onClick={(): void => {
              if (hasDuplicateRecordIds()) {
                setState('duplicateWarning');
                return;
              }

              doQueryExport(
                '/stored_query/exportwebportal/',
                undefined,
                undefined,
                undefined
              );
            }}
          >
            {queryText.exportToWebPortal()}
          </QueryButton>
        )}
    </>
  );
}
