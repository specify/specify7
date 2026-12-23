import type L from 'leaflet';
import React from 'react';

import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { localityText } from '../../localization/locality';
import { queryText } from '../../localization/query';
import { f } from '../../utils/functools';
import type { RA, WritableArray } from '../../utils/types';
import { filterArray } from '../../utils/types';
import { Progress } from '../Atoms';
import { Button } from '../Atoms/Button';
import { fetchRows } from '../DataModel/collection';
import { formatRelationshipPath } from '../DataModel/helpers';
import { getResourceViewUrl } from '../DataModel/resource';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import type { Tables } from '../DataModel/types';
import { raise, softFail } from '../Errors/Crash';
import { formatLocalityData, getMarkersFromLocalityData } from '../Leaflet';
import type { LeafletInstance } from '../Leaflet/addOns';
import { queryMappingLocalityColumns } from '../Leaflet/config';
import type { LocalityData } from '../Leaflet/helpers';
import {
  fetchLocalityDataFromResource,
  formatLocalityDataObject,
} from '../Leaflet/localityRecordDataExtractor';
import { LeafletMap } from '../Leaflet/Map';
import { findLocalityColumnsInDataSet } from '../Leaflet/wbLocalityDataExtractor';
import { Dialog, LoadingScreen } from '../Molecules/Dialog';
import { extractQueryTaxonId, useExtendedMap } from '../SpecifyNetwork/Map';
import type { BrokerData } from '../SpecifyNetwork/Overlay';
import { useMapData } from '../SpecifyNetwork/Overlay';
import { defaultColumnOptions } from '../WbPlanView/linesGetter';
import type { SplitMappingPath } from '../WbPlanView/mappingHelpers';
import {
  getGenericMappingPath,
  mappingPathToString,
  splitJoinedMappingPath,
} from '../WbPlanView/mappingHelpers';
import type { QueryFieldSpec } from './fieldSpec';
import type { QueryField } from './helpers';
import type { QueryResultRow } from './Results';
import { getResultRecordIds, isResultRowSelected } from './Results';
import type { SelectedQuery } from './selection';
import { isSelectionEmpty, maxMapSelectionRows } from './selection';
import {
  fetchSelectedQueryCount,
  useSelectedQueryResults,
} from './useSelectedQuery';

export function QueryToMap({
  results,
  totalCount,
  selectedRows,
  selectedQuery,
  exactSelectedCount,
  table,
  fieldSpecs,
  fields,
  onFetchMore: handleFetchMore,
}: {
  readonly results: RA<QueryResultRow>;
  readonly totalCount: number | undefined;
  readonly selectedRows: ReadonlySet<number>;
  readonly selectedQuery?: SelectedQuery;
  readonly exactSelectedCount?: number;
  readonly table: SpecifyTable;
  readonly fieldSpecs: RA<QueryFieldSpec>;
  readonly fields: RA<QueryField>;
  readonly onFetchMore: (() => Promise<RA<QueryResultRow> | void>) | undefined;
}): JSX.Element | null {
  const [isOpen, handleOpen, handleClose] = useBooleanState();
  const ids = useSelectedResults(results, selectedRows);
  const mapQuery = React.useMemo(
    () =>
      isOpen && selectedQuery !== undefined ? { ...selectedQuery } : undefined,
    [isOpen, selectedQuery]
  );
  const [counted, setCounted] = React.useState<{
    readonly query: SelectedQuery;
    readonly count: number;
  }>();
  const knownCount =
    selectedQuery !== undefined && isSelectionEmpty(selectedQuery.selection)
      ? 0
      : exactSelectedCount;
  const selectedCount =
    knownCount ??
    (counted !== undefined && counted.query === mapQuery
      ? counted.count
      : undefined);
  React.useEffect(() => {
    if (mapQuery === undefined || knownCount !== undefined) return;
    let current = true;
    fetchSelectedQueryCount(mapQuery)
      .then((count) => {
        if (current) setCounted({ query: mapQuery, count });
      })
      .catch((error) => {
        if (!current) return;
        handleClose();
        raise(error);
      });
    return (): void => {
      current = false;
    };
  }, [mapQuery, knownCount, handleClose]);

  const selectionTooLarge =
    selectedQuery !== undefined && (selectedCount ?? 0) > maxMapSelectionRows;
  const selectionEmpty = selectedCount === 0;
  const loadSelectedRows =
    isOpen &&
    selectedCount !== undefined &&
    !selectionTooLarge &&
    !selectionEmpty;
  // Rows can change between the count and the first page.
  const selectedResults = useSelectedQueryResults(
    mapQuery,
    loadSelectedRows,
    undefined,
    true
  );
  const selectedRowsLoaded = selectedResults.results[0];
  const mapCount =
    selectedCount === undefined
      ? undefined
      : (selectedResults.exactCount ??
        Math.max(selectedCount, selectedResults.navigationCount ?? 0));
  const mapResults = (
    selectedQuery === undefined
      ? ids
      : selectedRowsLoaded?.slice(0, maxMapSelectionRows)
  )?.filter((row): row is QueryResultRow => row !== undefined);
  const loadedCount = selectedRowsLoaded?.length ?? 0;
  const remaining = maxMapSelectionRows - loadedCount;
  const limitMessage =
    selectionTooLarge ||
    (selectedResults.navigationCount ?? 0) > maxMapSelectionRows
      ? queryText.mapSelectionLimit({ limit: maxMapSelectionRows })
      : undefined;
  const mapMessage =
    limitMessage ??
    (selectionEmpty || mapResults?.length === 0
      ? commonText.noResults()
      : undefined);
  const localityMappings = React.useMemo(
    () => fieldSpecsToLocalityMappings(table.name, fieldSpecs),
    [table.name, fieldSpecs]
  );
  return localityMappings.length === 0 ? null : (
    <>
      <Button.Small
        disabled={results.length === 0 || selectionTooLarge || selectionEmpty}
        title={limitMessage}
        onClick={handleOpen}
      >
        {localityText.geoMap()}
      </Button.Small>
      {isOpen &&
        (mapMessage !== undefined ? (
          <Dialog
            buttons={commonText.close()}
            header={localityText.geoMap()}
            onClose={handleClose}
          >
            {mapMessage}
          </Dialog>
        ) : mapResults === undefined ? (
          <LoadingScreen />
        ) : (
          <QueryToMapDialog
            fields={fields}
            localityMappings={localityMappings}
            results={mapResults}
            tableName={table.name}
            totalCount={selectedQuery === undefined ? totalCount : mapCount}
            onClose={handleClose}
            onFetchMore={
              selectedQuery === undefined
                ? selectedRows.size > 0
                  ? undefined
                  : handleFetchMore
                : selectedResults.canFetchMore &&
                    (mapCount ?? 0) > loadedCount &&
                    remaining > 0
                  ? async () => {
                      const page = await selectedResults.onFetchMore();
                      return page?.slice(0, remaining);
                    }
                  : undefined
            }
          />
        ))}
    </>
  );
}

function useSelectedResults(
  results: RA<QueryResultRow | undefined>,
  selectedRows: ReadonlySet<number>
): RA<QueryResultRow | undefined> {
  return React.useMemo(
    () =>
      selectedRows.size === 0
        ? results
        : results.filter(
            (result) =>
              result !== undefined && isResultRowSelected(result, selectedRows)
          ),
    [results, selectedRows]
  );
}

type LocalityColumn = {
  readonly localityColumn: string;
  readonly columnIndex: number;
};

type LocalityMapping = {
  readonly columns: RA<LocalityColumn>;
  readonly localityPath: RA<string>;
  readonly localityIdIndex: number;
};

export function fieldSpecsToLocalityMappings(
  tableName: keyof Tables,
  fieldSpecs: RA<QueryFieldSpec>
): RA<LocalityMapping> {
  const splitPaths = fieldSpecsToMappingPaths(fieldSpecs);
  const mappingPaths = splitPaths.map(({ mappingPath }) =>
    mappingPathToString(mappingPath)
  );
  return findLocalityColumnsInDataSet(tableName, splitPaths).map(
    (localityColumns) => {
      const mapped = Object.entries(localityColumns)
        .filter(([key]) => queryMappingLocalityColumns.includes(key))
        .map(([localityColumn, mapping]) => {
          const pathToLocalityField = splitJoinedMappingPath(localityColumn);
          if (pathToLocalityField.length !== 2)
            throw new Error('Only direct locality fields are supported');
          const fieldName = pathToLocalityField.at(-1)!;
          return {
            localityColumn: fieldName,
            columnIndex: mappingPaths.indexOf(mapping),
          };
        });

      const basePath = splitJoinedMappingPath(
        localityColumns['locality.longitude1']
      ).slice(0, -1);
      const idPath = mappingPathToString([...basePath, 'localityId']);
      return {
        columns: mapped,
        localityPath: getGenericMappingPath(basePath),
        localityIdIndex: mappingPaths.indexOf(idPath),
      };
    }
  );
}

const fieldSpecsToMappingPaths = (
  fieldSpecs: RA<QueryFieldSpec>
): RA<SplitMappingPath> =>
  fieldSpecs
    .map((fieldSpec) => fieldSpec.toMappingPath())
    .map((mappingPath) => ({
      headerName: mappingPathToString(mappingPath),
      mappingPath,
      columnOptions: defaultColumnOptions,
    }));

type LocalityPoint = {
  readonly recordId: number;
  readonly localityId: number | undefined;
  readonly localityPath: RA<string>;
  readonly localityData: LocalityData;
};

export function QueryToMapDialog({
  results,
  brokerData,
  totalCount,
  localityMappings,
  tableName,
  fields,
  onClose: handleClose,
  onFetchMore: handleFetchMore,
}: {
  readonly results: RA<QueryResultRow>;
  readonly brokerData?: BrokerData;
  readonly totalCount: number | undefined;
  readonly localityMappings: RA<LocalityMapping>;
  readonly tableName: keyof Tables;
  readonly fields: RA<QueryField>;
  readonly onClose: () => void;
  readonly onFetchMore: (() => Promise<RA<QueryResultRow> | void>) | undefined;
}): JSX.Element {
  const [map, setMap] = React.useState<LeafletInstance | undefined>(undefined);
  const localityData = React.useRef<RA<LocalityPoint>>([]);
  const [initialData] = React.useState(() => {
    const extracted = extractLocalities(results, localityMappings);
    return {
      localityData: extracted.map(({ localityData }) => localityData),
      onClick: createClickCallback(tableName, extracted),
    };
  });

  const taxonId = React.useMemo(
    () => brokerData?.taxonId ?? extractQueryTaxonId(tableName, fields),
    [tableName, fields, brokerData?.taxonId]
  );
  const data = useMapData(brokerData, taxonId);
  const description = useExtendedMap(map, data);

  const markerCountRef = React.useRef(results.length);
  const mapRef = React.useRef(map);
  mapRef.current = map;

  const handleAddPoints = React.useCallback(
    (results: RA<QueryResultRow>) => {
      markerCountRef.current += results.length;
      /*
       * Need to add markers into queue rather than directly to the map because
       * the map might not be initialized yet (the map is only initialized after
       * some markers are fetched, so that it can open to correct position)
       */
      localityData.current = [
        ...localityData.current,
        ...extractLocalities(results, localityMappings),
      ];

      if (mapRef.current === undefined) return;
      addLeafletMarkers(tableName, mapRef.current, localityData.current);
      localityData.current = [];
    },
    [tableName, localityMappings]
  );

  useFetchLoop(handleFetchMore, handleAddPoints);

  React.useEffect(() => {
    if (map === undefined || localityData.current.length === 0) return;
    addLeafletMarkers(tableName, map, localityData.current);
    localityData.current = [];
  }, [map, tableName]);

  /*
   * The below is used for sanity checking at un-mount.
   * A unit test for this functionality is tricky. A runtime check is simpler
   */
  React.useEffect(
    () => () => {
      if (mapRef.current === undefined) return;
      if (mapRef.current?.sp7MarkerCount !== markerCountRef.current) {
        // This way, if the error happens in development mode, it can be caught more easily. (log checks may be easy to forget)
        softFail(
          new Error(
            `Expected the counts to match: Expected: ${markerCountRef.current}. Got: ${mapRef.current?.sp7MarkerCount}`
          )
        );
      }
    },
    []
  );

  return typeof initialData === 'object' ? (
    <LeafletMap
      /*
       * This will only add initial locality data
       * That is needed so that the map can zoom in to correct place
       */
      description={description}
      forwardRef={setMap}
      header={
        typeof totalCount === 'number'
          ? results.length === totalCount
            ? localityText.queryMapAll({
                plotted: results.length,
              })
            : localityText.queryMapSubset({
                plotted: results.length,
                total: totalCount,
              })
          : localityText.geoMap()
      }
      headerButtons={
        typeof totalCount === 'number' && totalCount !== results.length ? (
          <Progress
            aria-hidden
            className="flex-1"
            max={totalCount}
            value={results.length}
          />
        ) : undefined
      }
      localityPoints={initialData.localityData}
      onClose={handleClose}
      onMarkerClick={initialData.onClick}
    />
  ) : (
    <LoadingScreen />
  );
}

const extractLocalities = (
  results: RA<QueryResultRow>,
  localityMappings: RA<LocalityMapping>
): RA<LocalityPoint> =>
  filterArray(
    results.flatMap((row) => {
      // Use the same record from a grouped row for both the lookup and link.
      const [recordId] = getResultRecordIds(row);
      if (recordId === undefined) return [];
      return localityMappings.map(
        ({ columns, localityIdIndex, localityPath }) => {
          const fields = columns.map(
            ({ localityColumn, columnIndex }) =>
              [
                [localityColumn],
                // "+1" is to compensate for queryIdField
                row[columnIndex + 1]?.toString() ?? null,
              ] as const
          );
          const localityData = formatLocalityDataObject(fields);
          // A missing phantom field must not resolve to the base ID in column zero.
          const localityId =
            localityIdIndex < 0
              ? undefined
              : f.parseInt(row[localityIdIndex + 1]?.toString());
          return localityData === false
            ? undefined
            : { recordId, localityId, localityPath, localityData };
        }
      );
    })
  );

async function lookupLocalityId(
  tableName: keyof Tables,
  { recordId, localityPath, localityData }: LocalityPoint
): Promise<number | undefined> {
  if (localityPath.length === 0) return recordId;

  // Match the coordinates in case this path leads to more than one locality.
  const field = (name: string): string =>
    formatRelationshipPath(...localityPath, name);
  const idField = field('id');
  const rows = await fetchRows(
    tableName,
    { fields: { [idField]: ['number'] }, distinct: true, limit: 2 },
    {
      id: recordId,
      [field('latitude1')]: localityData['locality.latitude1'].value,
      [field('longitude1')]: localityData['locality.longitude1'].value,
    }
  );
  return rows.length === 1 ? rows[0][idField] : undefined;
}

async function loadPopupData(
  tableName: keyof Tables,
  point: LocalityPoint
): Promise<LocalityData> {
  const id = point.localityId ?? (await lookupLocalityId(tableName, point));
  // Keep the record link if the coordinates don't identify one locality.
  if (typeof id !== 'number') return point.localityData;
  const data = await fetchLocalityDataFromResource(
    new tables.Locality.Resource({ id })
  );
  return data === false ? point.localityData : data;
}

function createClickCallback(
  tableName: keyof Tables,
  points: RA<LocalityPoint>
): (index: number, event: L.LeafletEvent) => Promise<void> {
  const fullLocalityData: WritableArray<Promise<LocalityData> | undefined> = [];

  return async (index, { target: marker }): Promise<void> => {
    const point = points[index];
    const popup =
      fullLocalityData[index] ??
      loadPopupData(tableName, point).catch((error: Error) => {
        fullLocalityData[index] = undefined;
        softFail(error);
        return point.localityData;
      });
    fullLocalityData[index] = popup;
    const localityData = await popup;
    (marker as L.Marker)
      .getPopup()
      ?.setContent(
        formatLocalityData(
          localityData,
          getResourceViewUrl(tableName, point.recordId),
          true
        )
      );
  };
}

function addLeafletMarkers(
  tableName: keyof Tables,
  map: LeafletInstance,
  points: RA<LocalityPoint>
): void {
  if (points.length === 0) return;

  const handleMarkerClick = createClickCallback(tableName, points);

  const markers = points.map(({ localityData }, index) =>
    getMarkersFromLocalityData({
      localityData,
      onMarkerClick: handleMarkerClick.bind(undefined, index),
    })
  );

  map.addMarkers(markers);
}

/**
 * Fetch query results until all are fetched
 */
function useFetchLoop(
  handleFetchMore: (() => Promise<RA<QueryResultRow> | void>) | undefined,
  handleAdd: (results: RA<QueryResultRow>) => void
): void {
  const [lastResults, setLastResults] =
    React.useState<RA<QueryResultRow> | void>(undefined);
  React.useEffect(() => {
    void handleFetchMore?.()
      .then((results) => {
        if (destructorCalled) return;
        setLastResults(results);
        f.maybe(results, handleAdd);
      })
      .catch(softFail);
    let destructorCalled = false;
    return (): void => {
      destructorCalled = true;
    };
  }, [handleFetchMore, handleAdd, lastResults]);
}
