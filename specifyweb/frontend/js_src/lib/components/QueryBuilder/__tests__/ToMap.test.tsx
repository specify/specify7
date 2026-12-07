import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';

import { requireContext } from '../../../tests/helpers';
import { commonText } from '../../../localization/common';
import { localityText } from '../../../localization/locality';
import { queryText } from '../../../localization/query';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import { LoadingContext } from '../../Core/Contexts';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { tables } from '../../DataModel/tables';
import { serializeResource } from '../../DataModel/serializers';
import {
  defaultDataViewQuery,
  makeDataViewQuery,
} from '../../DataViews/queries';
import { QueryFieldSpec } from '../fieldSpec';
import { fieldSpecsToLocalityMappings, QueryToMap } from '../ToMap';
import type { QuerySelection } from '../selection';
import { allSelection, maxMapSelectionRows } from '../selection';
import { useSelectedQueryCount } from '../useSelectedQuery';

requireContext();

const mockAddMarkers = jest.fn();
jest.mock('../../Leaflet/Map', () => ({
  LeafletMap: ({
    forwardRef,
    header,
    localityPoints,
    onClose,
  }: {
    readonly forwardRef: (map: {
      readonly sp7MarkerCount: number;
      readonly addMarkers: (markers: readonly unknown[]) => void;
    }) => void;
    readonly header: string;
    readonly localityPoints: readonly unknown[];
    readonly onClose: () => void;
  }) => {
    const { useEffect } = jest.requireActual<typeof React>('react');
    useEffect(() => {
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
    }, [forwardRef, localityPoints]);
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
      // Keep a regression from issuing unbounded requests in this test.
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
  function Map({
    version = 0,
    refresh,
    selection = selectedQuery.selection,
  }: {
    readonly version?: number;
    readonly refresh?: number;
    readonly selection?: QuerySelection;
  }) {
    const currentQuery = React.useMemo(
      () => ({ ...selectedQuery, selection }),
      [selection]
    );
    const { exactCount } = useSelectedQueryCount(
      currentQuery,
      total,
      rows,
      refresh
    );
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
            selectedQuery={currentQuery}
            exactSelectedCount={exactCount}
            countVersion={version.toString()}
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

// [QueryBuilder] Reuse the last map count until the selected IDs or data change
test('reuses the map count only for the same selection and results', async () => {
  const { Map, countCalls } = mapFixture(80, 40);
  const { rerender } = render(<Map />);
  const showAll = async () => {
    openMap();
    await screen.findByText(localityText.queryMapAll({ plotted: 80 }));
    closeMap();
  };
  await showAll();
  rerender(<Map selection={{ mode: 'include', ids: new Set([1]) }} />);
  await showAll();
  expect(countCalls()).toHaveLength(1);
  const selection = { mode: 'include' as const, ids: new Set([2]) };
  rerender(<Map selection={selection} />);
  expect(countCalls()).toHaveLength(1);
  await showAll();
  expect(countCalls()).toHaveLength(2);
  rerender(<Map selection={selection} version={1} />);
  await showAll();
  expect(countCalls()).toHaveLength(3);
});

// [QueryBuilder] Use a server count from a refresh without counting again
test('reuses the exact count from a refresh', async () => {
  const { Map, countCalls } = mapFixture(80, 40);
  const { rerender } = render(<Map refresh={0} />);
  await act(async () => rerender(<Map refresh={1} />));
  expect(countCalls()).toHaveLength(1);
  openMap();
  expect(
    await screen.findByText(localityText.queryMapAll({ plotted: 80 }))
  ).toBeInTheDocument();
  expect(countCalls()).toHaveLength(1);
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
