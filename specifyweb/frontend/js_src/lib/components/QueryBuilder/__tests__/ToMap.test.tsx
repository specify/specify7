import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';

import { commonText } from '../../../localization/common';
import { localityText } from '../../../localization/locality';
import { queryText } from '../../../localization/query';
import { requireContext } from '../../../tests/helpers';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import { LoadingContext } from '../../Core/Contexts';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import {
  defaultDataViewQuery,
  makeDataViewQuery,
} from '../../DataViews/queries';
import * as localityExtractor from '../../Leaflet/localityRecordDataExtractor';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { QueryFieldSpec } from '../fieldSpec';
import type { QueryResultRow } from '../Results';
import type { QuerySelection } from '../selection';
import { allSelection, maxMapSelectionRows } from '../selection';
import { fieldSpecsToLocalityMappings, QueryToMap } from '../ToMap';
import { useSelectedQueryCount } from '../useSelectedQuery';

requireContext();

const mockAddMarkers = jest.fn();
const mockPopup = { setContent: jest.fn((html: string): string => html) };
const mockMarkerEvent = {
  target: { getPopup: (): typeof mockPopup => mockPopup },
};
type MarkerClick = (
  index: number,
  event: typeof mockMarkerEvent
) => Promise<void>;
let mockMarkerClick: MarkerClick;
jest.mock('../../Leaflet/Map', () => ({
  LeafletMap: ({
    forwardRef,
    header,
    localityPoints,
    onClose,
    onMarkerClick,
  }: {
    readonly forwardRef: (map: {
      readonly sp7MarkerCount: number;
      readonly addMarkers: (markers: readonly unknown[]) => void;
    }) => void;
    readonly header: string;
    readonly localityPoints: readonly unknown[];
    readonly onClose: () => void;
    readonly onMarkerClick: MarkerClick;
  }) => {
    const { useEffect } = jest.requireActual<typeof React>('react');
    useEffect(() => {
      mockMarkerClick = onMarkerClick;
      let count = localityPoints.length;
      forwardRef({
        get sp7MarkerCount() {
          return count;
        },
        addMarkers: (markers) => {
          count += markers.length;
          mockAddMarkers(markers.length);
        },
      });
    }, [forwardRef, localityPoints, onMarkerClick]);
    return (
      <>
        <span>{header}</span>
        <button type="button" onClick={onClose}>
          Close map
        </button>
      </>
    );
  },
}));

afterEach(() => {
  jest.restoreAllMocks();
  mockAddMarkers.mockClear();
});

function mapFixture(
  total: number,
  loaded: number,
  selection: QuerySelection = { mode: 'include', ids: new Set([1]) },
  selectedTotal = total,
  availableRows = selectedTotal
) {
  const row = [1, 40, -80, 1];
  const rows = Array.from({ length: loaded }, () => row);
  const selectedQuery = {
    query: serializeResource(
      makeDataViewQuery('Locality', defaultDataViewQuery('Locality'))
    ),
    selection,
  };
  const fieldSpecs = ['latitude1', 'longitude1', 'localityId'].map((field) =>
    QueryFieldSpec.fromPath('Locality', [field])
  );
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockImplementation(async (_, options) => {
      const { countonly, offset, limit } = options?.body as {
        readonly countonly: boolean;
        readonly offset: number;
        readonly limit: number;
      };
      // Stop a broken pager from fetching forever.
      if (availableRows !== selectedTotal && ajax.mock.calls.length > 4)
        return new Promise(() => undefined);
      return {
        data: countonly
          ? { count: selectedTotal }
          : {
              results: Array.from(
                { length: Math.min(limit, availableRows - offset) },
                () => row
              ),
            },
        status: Http.OK,
        response: new Response('', { status: Http.OK }),
      };
    });
  const bodies = () => ajax.mock.calls.map(([, options]) => options?.body);
  const countCalls = () =>
    bodies().filter(
      (body) => (body as { readonly countonly?: boolean })?.countonly
    );
  function Map() {
    const { exactCount } = useSelectedQueryCount(selectedQuery, total, rows);
    return (
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={jest.fn()}>
          <QueryToMap
            results={rows}
            totalCount={total}
            selectedRows={new Set()}
            table={tables.Locality}
            fields={[]}
            fieldSpecs={fieldSpecs}
            selectedQuery={selectedQuery}
            exactSelectedCount={exactCount}
            onFetchMore={undefined}
          />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );
  }
  return { Map, ajax, bodies, countCalls };
}

const openMap = () =>
  fireEvent.click(screen.getByRole('button', { name: localityText.geoMap() }));
const closeMap = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Close map' }));

const recordId = 17;
const localityId = 108;
const latitude = 40;
const longitude = -80;
const distinctRow = ['17,91', latitude, longitude] as const;

function openSinglePoint(
  table: 'CollectingTrip' | 'CollectionObject' | 'Locality',
  row: QueryResultRow,
  matches = [[localityId]]
): {
  readonly ajax: jest.SpiedFunction<typeof ajaxModule.ajax>;
  readonly fetchLocality: jest.SpiedFunction<
    typeof localityExtractor.fetchLocalityDataFromResource
  >;
} {
  const ajax = jest.spyOn(ajaxModule, 'ajax').mockResolvedValue({
    data: matches,
    status: Http.OK,
    response: new Response('', { status: Http.OK }),
  });
  const fetchLocality = jest
    .spyOn(localityExtractor, 'fetchLocalityDataFromResource')
    .mockResolvedValue({
      'locality.localityname': { headerName: 'Locality', value: 'Lawrence' },
    });
  const path = {
    CollectionObject: ['collectingEvent', 'locality'],
    CollectingTrip: ['collectingEvents', '#1', 'locality'],
    Locality: [],
  }[table];
  const fieldSpecs = ['latitude1', 'longitude1', 'localityId']
    .slice(0, row.length - 1)
    .map((field) => QueryFieldSpec.fromPath(table, [...path, field]));
  render(
    <QueryToMap
      fields={[]}
      fieldSpecs={fieldSpecs}
      results={[row]}
      selectedRows={new Set()}
      table={tables[table]}
      totalCount={1}
      onFetchMore={undefined}
    />
  );
  openMap();
  return { ajax, fetchLocality };
}

async function clickMarker(): Promise<string> {
  mockPopup.setContent.mockClear();
  await act(async () => {
    await mockMarkerClick(0, mockMarkerEvent);
  });
  return mockPopup.setContent.mock.calls[0][0];
}

test.each([
  ['CollectionObject', 'collectingevent'],
  ['CollectingTrip', 'collectingevents'],
] as const)(
  'resolves a grouped %s row through the coordinate path',
  async (table, relation) => {
    const { ajax, fetchLocality } = openSinglePoint(table, distinctRow);
    const popup = await clickMarker();
    expect(fetchLocality.mock.calls[0][0].id).toBe(localityId);
    const url = new URL(ajax.mock.calls[0][0], globalThis.location.href);
    expect(url.pathname).toBe(
      `/table_rows/specify_rows/${table.toLowerCase()}/`
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      id: '17',
      [`${relation}__locality__latitude1`]: '40',
      [`${relation}__locality__longitude1`]: '-80',
      fields: `${relation}__locality__id`,
      distinct: 'true',
      limit: '2',
    });
    expect(popup).toContain('Lawrence');
    expect(popup).toContain(`/specify/view/${table.toLowerCase()}/17/`);
  }
);

test('looks up the locality only on the first marker click', async () => {
  const { ajax, fetchLocality } = openSinglePoint(
    'CollectionObject',
    distinctRow
  );
  expect(ajax).not.toHaveBeenCalled();
  expect(fetchLocality).not.toHaveBeenCalled();
  const popup = await clickMarker();
  await expect(clickMarker()).resolves.toBe(popup);
  expect(ajax).toHaveBeenCalledTimes(1);
  expect(fetchLocality).toHaveBeenCalledTimes(1);
});

test.each([
  ['CollectionObject', [recordId, latitude, longitude, localityId], localityId],
  ['Locality', distinctRow, recordId],
] as const)('uses the available locality ID for %s', async (table, row, id) => {
  const { ajax, fetchLocality } = openSinglePoint(table, row);
  await clickMarker();
  expect(ajax).not.toHaveBeenCalled();
  expect(fetchLocality.mock.calls[0][0].id).toBe(id);
});

test.each([{ matches: [] }, { matches: [[localityId], [localityId + 1]] }])(
  'keeps the record link when locality lookup returns $matches',
  async ({ matches }) => {
    const { fetchLocality } = openSinglePoint(
      'CollectionObject',
      distinctRow,
      matches
    );
    await expect(clickMarker()).resolves.toContain(
      '/specify/view/collectionobject/17/'
    );
    expect(fetchLocality).not.toHaveBeenCalled();
  }
);

// [QueryBuilder] Count all selected rows before loading GeoMap pages
test('maps joined rows past the table count', async () => {
  const { Map, ajax, bodies } = mapFixture(80, 40);
  render(<Map />);
  expect(ajax).not.toHaveBeenCalled();
  openMap();
  await waitFor(() =>
    expect(bodies()).toEqual([
      expect.objectContaining({
        countonly: true,
        selection: { mode: 'include', ids: [1] },
      }),
      expect.objectContaining({ countonly: false, offset: 0, limit: 41 }),
      expect.objectContaining({ countonly: false, offset: 40, limit: 41 }),
    ])
  );
  expect(
    await screen.findByText(localityText.queryMapAll({ plotted: 80 }))
  ).toBeInTheDocument();
});

// [QueryBuilder] Do not plot the previous rows twice on a short last page
test('plots only new rows on the last page', async () => {
  const { Map } = mapFixture(85, 40);
  render(<Map />);
  openMap();
  await screen.findByText(localityText.queryMapAll({ plotted: 85 }));
  await waitFor(() => expect(mockAddMarkers.mock.calls).toEqual([[40], [5]]));
});

// [QueryBuilder] Stop paging if there are fewer rows than the server counted
test('stops at the last available map row when the count is stale', async () => {
  const { Map, bodies } = mapFixture(85, 40, undefined, 85, 82);
  render(<Map />);
  openMap();
  await screen.findByText(localityText.queryMapAll({ plotted: 82 }));
  expect(bodies()).toHaveLength(4);
  expect(mockAddMarkers.mock.calls).toEqual([[40], [2]]);
});

// [QueryBuilder] Skip the map count request if the selected count is known
test.each([
  ['all rows are loaded', 80, undefined],
  ['Select All has no exceptions', 40, allSelection()],
] as const)('does not count again when %s', async (_, loaded, selection) => {
  const { Map, countCalls } = mapFixture(80, loaded, selection);
  render(<Map />);
  openMap();
  expect(
    await screen.findByText(localityText.queryMapAll({ plotted: 80 }))
  ).toBeInTheDocument();
  expect(countCalls()).toEqual([]);
});

// [QueryBuilder] Count again when reopening a partially loaded selection
test('counts on each map open, not on close', async () => {
  const { Map, countCalls } = mapFixture(80, 40);
  render(<Map />);
  openMap();
  await screen.findByText(localityText.queryMapAll({ plotted: 80 }));
  closeMap();
  expect(countCalls()).toHaveLength(1);
  openMap();
  await screen.findByText(localityText.queryMapAll({ plotted: 80 }));
  expect(countCalls()).toHaveLength(2);
});

// [QueryBuilder] Check the real map limit before fetching any selected rows
test.each([0, maxMapSelectionRows + 1])(
  'does not fetch rows after a count of %i',
  async (selectedTotal) => {
    const total = maxMapSelectionRows + 2;
    const { Map, bodies } = mapFixture(
      total,
      40,
      { mode: 'exclude', ids: new Set([2]) },
      selectedTotal
    );
    render(<Map />);
    openMap();
    expect(
      await screen.findByText(
        selectedTotal === 0
          ? commonText.noResults()
          : queryText.mapSelectionLimit({ limit: maxMapSelectionRows })
      )
    ).toBeInTheDocument();
    expect(bodies()).toEqual([
      expect.objectContaining({
        countonly: true,
        selection: { mode: 'exclude', ids: [2] },
      }),
    ]);
  }
);

// [QueryBuilder] Load more map rows when the selected count is too low
test('loads rows past a stale map count', async () => {
  const { Map, bodies } = mapFixture(41, 40, undefined, 40, 41);
  render(<Map />);
  await act(async () => openMap());
  await waitFor(() =>
    expect(bodies()).toEqual([
      expect.objectContaining({ countonly: true }),
      expect.objectContaining({ countonly: false, offset: 0 }),
      expect.objectContaining({ countonly: false, offset: 40 }),
    ])
  );
  await screen.findByText(localityText.queryMapAll({ plotted: 41 }));
  expect(mockAddMarkers.mock.calls).toEqual([[1]]);
});

test('fieldSpecsToLocalityMappings', () =>
  expect(
    fieldSpecsToLocalityMappings(
      'CollectionObject',
      [
        ['catalogNumber'],
        ['determinations', '#1', 'taxon', '$-any', 'fullName'],
        ['determinations', '#1', 'taxon', '$Species', 'taxonId'],
        ['determinations', '#1', 'isCurrent'],
        ['collectingEvent', 'locality'],
      ].map((path) => QueryFieldSpec.fromPath('CollectionObject', path))
    )
  ).toMatchInlineSnapshot(`[]`));

test.each([0, maxMapSelectionRows, maxMapSelectionRows + 1])(
  'enforces the map selection limit for %i result rows',
  (selectedCount) => {
    const fieldSpecs = ['latitude1', 'longitude1', 'localityId'].map((field) =>
      QueryFieldSpec.fromPath('Locality', [field])
    );
    const query = serializeResource(
      makeDataViewQuery('Locality', defaultDataViewQuery('Locality'))
    );
    render(
      <QueryToMap
        results={[[1, 40, -80, 1]]}
        totalCount={1_000_000}
        selectedRows={new Set()}
        table={tables.Locality}
        fields={[]}
        fieldSpecs={fieldSpecs}
        selectedQuery={{
          query,
          selection: { mode: 'exclude', ids: new Set() },
        }}
        exactSelectedCount={selectedCount}
        onFetchMore={undefined}
      />
    );
    const button = screen.getByRole('button', { name: localityText.geoMap() });
    if (selectedCount === 0 || selectedCount > maxMapSelectionRows)
      expect(button).toBeDisabled();
    else expect(button).toBeEnabled();
    if (selectedCount > maxMapSelectionRows)
      expect(button).toHaveAttribute(
        'title',
        queryText.mapSelectionLimit({ limit: maxMapSelectionRows })
      );
  }
);
