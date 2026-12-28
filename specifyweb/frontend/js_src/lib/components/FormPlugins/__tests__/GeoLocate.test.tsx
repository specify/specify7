import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { localityText } from '../../../localization/locality';
import { requireContext } from '../../../tests/helpers';
import { LoadingContext } from '../../Core/Contexts';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { tables } from '../../DataModel/tables';
import type { Geography } from '../../DataModel/types';
import { hasTablePermission } from '../../Permissions/helpers';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { GeoLocatePlugin } from '../GeoLocate';

jest.mock('../../Permissions/helpers', () => ({
  ...jest.requireActual('../../Permissions/helpers'),
  hasTablePermission: jest.fn(),
}));

requireContext();

beforeEach(() => {
  jest
    .mocked(hasTablePermission)
    .mockImplementation((tableName) => tableName === 'Locality');
});

const portalRoot = document.createElement('div');
beforeAll(() => {
  portalRoot.id = 'portal-root';
  document.body.append(portalRoot);
});
afterAll(() => portalRoot.remove());

function makeGeography(
  name: string,
  rank: string,
  parent: SpecifyResource<Geography> | null,
  rankId: number = { Country: 200, State: 300, County: 400 }[rank] ?? 0
): SpecifyResource<Geography> {
  const geography = new tables.Geography.Resource(
    { name },
    { noBusinessRules: true }
  );
  geography.set(
    'definitionItem',
    new tables.GeographyTreeDefItem.Resource(
      { name: rank, rankId },
      { noBusinessRules: true }
    )
  );
  if (parent !== null) geography.set('parent', parent);
  return geography;
}

test.each([
  ['Pays', 'Région', 'Département'],
  ['País', 'Estado', 'Condado'],
])(
  'uses localized geography ranks %s, %s, %s',
  async (countryRank, stateRank, countyRank) => {
    const country = makeGeography('France', countryRank, null, 200);
    const state = makeGeography('Île-de-France', stateRank, country, 300);
    const county = makeGeography('Paris', countyRank, state, 400);
    const locality = new tables.Locality.Resource(
      { localityName: 'Paris' },
      { noBusinessRules: true }
    );
    locality.set('geography', county);
    const user = userEvent.setup();
    render(
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={(promise) => void promise}>
          <GeoLocatePlugin resource={locality} />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
    });
    const iframe = await screen.findByTitle('GEOLocate');
    expect(
      Object.fromEntries(new URL(iframe.getAttribute('src')!).searchParams)
    ).toEqual(
      expect.objectContaining({
        country: 'France',
        state: 'Île-de-France',
        county: 'Paris',
      })
    );
  }
);

test.each([
  { countryId: 300, stateId: 200, customRank: false },
  { countryId: 250, stateId: 300, customRank: true },
])(
  'keeps Country at ID $countryId when another rank occupies ID 200',
  async ({ countryId, stateId, customRank }) => {
    const region = customRank
      ? makeGeography('North America', 'Region', null, 200)
      : null;
    const country = makeGeography('USA', 'Country', region, countryId);
    const state = makeGeography('Kansas', 'State', country, stateId);
    const locality = new tables.Locality.Resource(
      { localityName: 'Lawrence' },
      { noBusinessRules: true }
    );
    locality.set('geography', state);
    const user = userEvent.setup();

    render(
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={(promise) => void promise}>
          <GeoLocatePlugin resource={locality} />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
    });
    const iframe = await screen.findByTitle('GEOLocate');
    expect(
      Object.fromEntries(new URL(iframe.getAttribute('src')!).searchParams)
    ).toEqual(
      expect.objectContaining({
        country: 'USA',
        state: 'Kansas',
      })
    );
  }
);

test('omits ancestry levels with conflicting values and reports them', async () => {
  const country = makeGeography('USA', 'Country', null);
  const ancestorState = makeGeography('Kansas', 'State', country);
  const duplicateState = makeGeography('Nebraska', 'State', ancestorState);
  const county = makeGeography('Douglas', 'County', duplicateState);
  const locality = new tables.Locality.Resource(
    { localityName: 'Lawrence' },
    { noBusinessRules: true }
  );
  locality.set('geography', county);
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});

  render(
    <UnloadProtectsContext.Provider value={[]}>
      <LoadingContext.Provider value={(promise) => void promise}>
        <GeoLocatePlugin resource={locality} />
      </LoadingContext.Provider>
    </UnloadProtectsContext.Provider>
  );
  const user = userEvent.setup();
  await act(async () => {
    await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
  });
  const iframe = await screen.findByTitle('GEOLocate');
  const params = new URL(iframe.getAttribute('src')!).searchParams;

  expect(params.get('country')).toBe('USA');
  expect(params.get('county')).toBe('Douglas');
  expect(params.has('state')).toBe(false);
  expect(warning).toHaveBeenCalledWith(
    'Ambiguous GEOLocate level in ancestry: state (Nebraska, Kansas)'
  );
  warning.mockRestore();
});

test.each([
  { latitude: 38.98, longitude: -95.14 },
  { latitude: 0, longitude: -95.14 },
  { latitude: -38.98, longitude: 0 },
  { latitude: 0, longitude: 0 },
])(
  'sends locality geography and applies coordinates ($latitude, $longitude)',
  async ({ latitude, longitude }) => {
    const country = makeGeography('USA', 'Country', null);
    const state = makeGeography('Kansas', 'State', country);
    const county = makeGeography('Douglas', 'County', state);
    const locality = new tables.Locality.Resource(
      { localityName: 'Lawrence', latitude1: null, longitude1: null },
      { noBusinessRules: true }
    );
    locality.set('geography', county);
    const setLocalityField = jest.spyOn(locality, 'set');
    const user = userEvent.setup();

    render(
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={(promise) => void promise}>
          <GeoLocatePlugin resource={locality} />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );

    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
    });
    const iframe = await screen.findByTitle('GEOLocate');
    expect(screen.getByRole('dialog')).toBeVisible();
    const url = new URL(iframe.getAttribute('src')!);
    expect(url.origin).toBe('https://www.geo-locate.org');
    expect(url.pathname).toBe('/web/webgeoreflight.aspx');
    expect(Object.fromEntries(url.searchParams)).toEqual(
      expect.objectContaining({
        georef: 'run',
        locality: 'Lawrence',
        county: 'Douglas',
        state: 'Kansas',
        country: 'USA',
      })
    );
    expect(url.searchParams.has('points')).toBe(false);
    expect(setLocalityField).not.toHaveBeenCalled();

    act(() => {
      globalThis.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://www.geo-locate.org',
          data: `${latitude}|${longitude}|Unavailable|Unavailable`,
        })
      );
    });

    expect({
      latitude: locality.get('latitude1'),
      longitude: locality.get('longitude1'),
      latitudeText: locality.get('lat1text'),
      longitudeText: locality.get('long1text'),
      type: locality.get('latLongType'),
      method: locality.get('latLongMethod'),
    }).toEqual({
      latitude,
      longitude,
      latitudeText: latitude.toString(),
      longitudeText: longitude.toString(),
      type: 'Point',
      method: 'GEOLocate',
    });
    await waitFor(() =>
      expect(screen.queryByTitle('GEOLocate')).not.toBeInTheDocument()
    );
  }
);

test('shows the geography-required dialog when locality has no geography', async () => {
  const locality = new tables.Locality.Resource(
    { localityName: 'Lawrence', latitude1: null, longitude1: null },
    { noBusinessRules: true }
  );
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <LoadingContext.Provider value={(promise) => void promise}>
        <GeoLocatePlugin resource={locality} />
      </LoadingContext.Provider>
    </UnloadProtectsContext.Provider>
  );
  const user = userEvent.setup();
  await act(async () => {
    await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
  });
  await expect(
    screen.findByRole('dialog', {
      name: localityText.geographyRequired({
        geographyTable: tables.Geography.label,
      }),
    })
  ).resolves.toBeVisible();
  expect(screen.queryByTitle('GEOLocate')).not.toBeInTheDocument();
  expect(locality.get('latitude1')).toBeNull();
  expect(locality.get('longitude1')).toBeNull();
});

test.each([false, true])(
  'applies marker coordinates and uncertainty with existing details: %s',
  async (hasDetails) => {
    jest.mocked(hasTablePermission).mockReturnValue(true);
    const locality = new tables.Locality.Resource(
      { localityName: 'Lawrence', latitude1: null, longitude1: null },
      { noBusinessRules: true }
    );
    locality.set('geography', makeGeography('USA', 'Country', null));
    const originalDetails = hasDetails
      ? new tables.GeoCoordDetail.Resource(
          { maxUncertaintyEst: 100, maxUncertaintyEstUnit: 'm' },
          { noBusinessRules: true }
        )
      : undefined;
    if (originalDetails !== undefined)
      locality.set('geoCoordDetails', originalDetails);
    render(
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={(promise) => void promise}>
          <GeoLocatePlugin resource={locality} />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );
    const user = userEvent.setup();
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
    });
    await screen.findByTitle('GEOLocate');
    act(() => {
      globalThis.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://www.geo-locate.org',
          data: '38.111225|-96.00869|7061|Unavailable',
        })
      );
    });
    await waitFor(() =>
      expect(screen.queryByTitle('GEOLocate')).not.toBeInTheDocument()
    );
    const details = await locality.rgetPromise('geoCoordDetails');
    expect(details).not.toBeNull();
    expect({
      latitude: locality.get('latitude1'),
      longitude: locality.get('longitude1'),
      type: locality.get('latLongType'),
      method: locality.get('latLongMethod'),
      uncertainty: details?.get('maxUncertaintyEst'),
      unit: details?.get('maxUncertaintyEstUnit'),
      polygon: details?.get('errorPolygon') ?? null,
    }).toEqual({
      latitude: 38.111_225,
      longitude: -96.008_69,
      type: 'Point',
      method: 'GEOLocate',
      uncertainty: 7061,
      unit: 'm',
      polygon: null,
    });
  }
);

test.each([
  { latitude: 0, longitude: -95.14 },
  { latitude: -38.98, longitude: 0 },
  { latitude: 0, longitude: 0 },
])(
  'includes existing coordinates ($latitude, $longitude) in GeoLocate points',
  async ({ latitude, longitude }) => {
    const locality = new tables.Locality.Resource(
      {
        localityName: 'Test locality',
        latitude1: latitude,
        longitude1: longitude,
      },
      { noBusinessRules: true }
    );
    locality.set('geography', makeGeography('USA', 'Country', null));
    render(
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={(promise) => void promise}>
          <GeoLocatePlugin resource={locality} />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );
    const user = userEvent.setup();
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'GEOLocate' }));
    });
    const iframe = await screen.findByTitle('GEOLocate');
    const url = new URL(iframe.getAttribute('src')!);
    expect(url.searchParams.get('points')).toBe(
      `${latitude}|${longitude}|Test locality||`
    );
  }
);
