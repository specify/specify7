import { requireContext } from '../../../tests/helpers';
import * as treeRanks from '../../InitialContext/treeRanks';
import {
  geographyRankPaths,
  geoLocateLevel,
  geoLocateLevelForPath,
} from '../../Leaflet/geographyRanks';
import { findLocalityColumnsInDataSet } from '../../Leaflet/wbLocalityDataExtractor';
import { defaultColumnOptions } from '../../WbPlanView/linesGetter';
import { buildGeoLocateData } from '../GeoLocate';

requireContext();

test.each([
  ['en-us', 'Country', 'State', 'County'],
  ['ru-ru', 'Страна', 'Штат', 'Округ'],
  ['uk-ua', 'Країна', 'Область', 'Район'],
  ['fr-fr', 'Pays', 'Région', 'Département'],
  ['es-es', 'País', 'Estado', 'Condado'],
  ['de-ch', 'Land', 'Kanton', 'Bezirk'],
  ['pt-br', 'País', 'Estado', 'Condado'],
  ['hr-hr', 'Zemlja', 'Savezna država', 'Županija'],
  ['nb', 'Land', 'Delstat', 'Fylke'],
])(
  'resolves standard geography ranks for %s',
  (_locale, country, state, county) => {
    expect(geoLocateLevel(200, country)).toBe('country');
    expect(geoLocateLevel(300, state)).toBe('state');
    expect(geoLocateLevel(400, county)).toBe('county');
  }
);

test.each([
  [300, 'État', 'state'],
  [400, 'Comté', 'county'],
  [300, 'Bundesland', 'state'],
  [400, 'Landkreis', 'county'],
  [200, 'Region', undefined],
  [200, 'Estado', undefined],
  [300, 'Condado', undefined],
  [200, 'Région', undefined],
  [300, 'País', undefined],
  [400, 'Pays', undefined],
  [250, 'País', 'country'],
] as const)('maps rank %s, %s to %s', (rankId, rankName, expected) => {
  expect(geoLocateLevel(rankId, rankName)).toBe(expected);
});

test('includes Spanish geography ranks in qualified and unqualified paths', () => {
  const [tree] = treeRanks.getTreeDefinitions('Geography', 'all');
  const names: Record<number, string> = {
    200: 'País',
    300: 'Estado',
    400: 'Condado',
  };
  const spy = jest.spyOn(treeRanks, 'getTreeDefinitions').mockReturnValue([
    {
      definition: { ...tree.definition, name: 'España' },
      ranks: tree.ranks.map((rank) => ({
        ...rank,
        name: names[rank.rankId] ?? rank.name,
      })),
    },
  ]);
  try {
    expect(geographyRankPaths()).toEqual(
      ['$País', '$Estado', '$Condado'].flatMap((rank) => [
        ['Locality', 'geography', rank, 'name'],
        ['Locality', 'geography', '%España', rank, 'name'],
      ])
    );
  } finally {
    spy.mockRestore();
  }
});

test('keeps geography and locality when coordinates are blank', () => {
  const headers = ['Country', 'State', 'County', 'Locality', 'Lat', 'Lon'];
  const localityColumns = {
    'locality.geography.$country.name': 'Country',
    'locality.geography.$state.name': 'State',
    'locality.geography.$county.name': 'County',
    'locality.localityname': 'Locality',
    'locality.latitude1': 'Lat',
    'locality.longitude1': 'Lon',
  };

  expect(
    buildGeoLocateData(
      ['USA', 'Kansas', 'Douglas', 'Prairie Park', '', ''],
      headers,
      localityColumns
    )
  ).toEqual({
    country: 'USA',
    state: 'Kansas',
    county: 'Douglas',
    locality: 'Prairie Park',
  });
});

test('includes formatted point data when coordinates are present', () => {
  const headers = ['Country', 'Locality', 'Lat', 'Lon'];
  const localityColumns = {
    'locality.geography.$country.name': 'Country',
    'locality.localityname': 'Locality',
    'locality.latitude1': 'Lat',
    'locality.longitude1': 'Lon',
  };

  expect(
    buildGeoLocateData(
      ['USA', 'Prairie Park', '38:58:48 N', '95:14:24 W'],
      headers,
      localityColumns
    )
  ).toEqual({
    country: 'USA',
    locality: 'Prairie Park',
    points: '38.98|-95.24',
  });
});

test.each([
  {
    values: ['France', 'Canada'],
    country: undefined,
    warningExpected: true,
  },
  { values: ['France', 'France'], country: 'France', warningExpected: false },
  { values: [' France ', 'France'], country: 'France', warningExpected: false },
  { values: ['France', ''], country: 'France', warningExpected: false },
  { values: ['', 'Canada'], country: 'Canada', warningExpected: false },
  { values: ['', ''], country: undefined, warningExpected: false },
])(
  'handles duplicate geography levels with values $values',
  ({ values, country, warningExpected }) => {
    const [english] = treeRanks.getTreeDefinitions('Geography', 'all');
    const spy = jest.spyOn(treeRanks, 'getTreeDefinitions').mockReturnValue([
      {
        ...english,
        ranks: [
          ...english.ranks.map((rank) =>
            rank.rankId === 200 ? { ...rank, name: 'Pays' } : rank
          ),
          { ...english.ranks[0], rankId: 250, name: 'Country' },
        ],
      },
    ]);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const localityColumns = {
        'locality.geography.$pays.name': 'Pays',
        'locality.geography.$country.name': 'Custom country',
        'locality.localityname': 'Locality',
      };
      expect(
        buildGeoLocateData(
          [...values, 'Town'],
          ['Pays', 'Custom country', 'Locality'],
          localityColumns
        )
      ).toEqual({
        ...(country === undefined ? {} : { country }),
        locality: 'Town',
      });
      if (warningExpected)
        expect(warning).toHaveBeenCalledWith(
          'Ambiguous GEOLocate level in mapping: country (locality.geography.$pays.name, locality.geography.$country.name)'
        );
      else expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
      spy.mockRestore();
    }
  }
);

test.each([undefined, '%France'])(
  'extracts localized ranks with geography definition %s',
  (treeName) => {
    const [english] = treeRanks.getTreeDefinitions('Geography', 'all');
    const localizedNames: Record<number, string> = {
      200: 'Pays',
      300: 'Région',
      400: 'Département',
    };
    const french = {
      definition: { ...english.definition, id: 2, name: 'France' },
      ranks: [
        ...english.ranks.map((rank) => ({
          ...rank,
          name: localizedNames[rank.rankId] ?? rank.name,
        })),
        { ...english.ranks[0], rankId: 250, name: 'Province' },
      ],
    };
    const spy = jest
      .spyOn(treeRanks, 'getTreeDefinitions')
      .mockReturnValue([english, french]);
    try {
      const geographyPath = ['geography', ...(treeName ? [treeName] : [])];
      const keyPrefix = treeName
        ? 'locality.geography.%france'
        : 'locality.geography';
      const lines = (
        [
          ['Lat', ['latitude1']],
          ['Lon', ['longitude1']],
          ['Localité', ['localityName']],
          ['Pays', [...geographyPath, '$Pays', 'name']],
          ['Province', [...geographyPath, '$Province', 'name']],
          ['Région', [...geographyPath, '$Région', 'name']],
          ['Département', [...geographyPath, '$Département', 'name']],
        ] as const
      ).map(([headerName, mappingPath]) => ({
        headerName,
        mappingPath,
        columnOptions: defaultColumnOptions,
      }));
      const [columns] = findLocalityColumnsInDataSet('Locality', lines);
      expect(columns).toEqual({
        'locality.latitude1': 'Lat',
        'locality.longitude1': 'Lon',
        'locality.localityname': 'Localité',
        [`${keyPrefix}.$pays.name`]: 'Pays',
        [`${keyPrefix}.$région.name`]: 'Région',
        [`${keyPrefix}.$département.name`]: 'Département',
      });
      expect(
        buildGeoLocateData(
          ['', '', 'Paris', 'France', 'Province', 'Île-de-France', 'Paris'],
          lines.map(({ headerName }) => headerName),
          columns
        )
      ).toEqual({
        country: 'France',
        state: 'Île-de-France',
        county: 'Paris',
        locality: 'Paris',
      });
    } finally {
      spy.mockRestore();
    }
  }
);

test('keeps mapped geography in its own locality group', () => {
  const lines = ([1, 2] as const).flatMap((index) =>
    (
      [
        [`Lat ${index}`, 'latitude1'],
        [`Lon ${index}`, 'longitude1'],
        [`Country ${index}`, ['geography', '$Country', 'name']],
      ] as const
    ).map(([headerName, field]) => ({
      headerName,
      mappingPath: [
        'collectingEvents',
        `#${index}`,
        'locality',
        ...(typeof field === 'string' ? [field] : field),
      ],
      columnOptions: defaultColumnOptions,
    }))
  );
  expect(findLocalityColumnsInDataSet('CollectionObject', lines)).toEqual([
    {
      'locality.latitude1': 'Lat 1',
      'locality.longitude1': 'Lon 1',
      'locality.geography.$country.name': 'Country 1',
    },
    {
      'locality.latitude1': 'Lat 2',
      'locality.longitude1': 'Lon 2',
      'locality.geography.$country.name': 'Country 2',
    },
  ]);
});

test('resolves same-level candidates across unqualified geography ranks', () => {
  const [english] = treeRanks.getTreeDefinitions('Geography', 'all');
  const conflicting = {
    definition: { ...english.definition, id: 2, name: 'Other' },
    ranks: english.ranks.map((rank) => ({
      ...rank,
      name:
        rank.rankId === 300
          ? 'Country'
          : rank.rankId === 200
            ? 'Pays'
            : rank.name,
    })),
  };
  const spy = jest
    .spyOn(treeRanks, 'getTreeDefinitions')
    .mockReturnValue([english, conflicting]);
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect(
      geoLocateLevelForPath(['locality', 'geography', '$country', 'name'])
    ).toBe('country');
    expect(warning).not.toHaveBeenCalled();
    expect(
      geoLocateLevelForPath([
        'locality',
        'geography',
        '%other',
        '$country',
        'name',
      ])
    ).toBe('country');
  } finally {
    warning.mockRestore();
    spy.mockRestore();
  }
});

test('does not guess when a geography rank is unresolved in one definition', () => {
  const [english] = treeRanks.getTreeDefinitions('Geography', 'all');
  const countryDefinition = {
    ...english,
    ranks: english.ranks.map((rank) =>
      rank.rankId === 200 ? { ...rank, name: 'Région' } : rank
    ),
  };
  const stateDefinition = {
    definition: { ...english.definition, id: 2, name: 'Other' },
    ranks: english.ranks.map((rank) =>
      rank.rankId === 300 ? { ...rank, name: 'Région' } : rank
    ),
  };
  const spy = jest
    .spyOn(treeRanks, 'getTreeDefinitions')
    .mockReturnValue([countryDefinition, stateDefinition]);
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect(
      geoLocateLevelForPath(['locality', 'geography', '$région', 'name'])
    ).toBeUndefined();
    expect(warning).toHaveBeenCalledWith(
      'Ambiguous Geography rank in mapping: locality.geography.$région.name'
    );
  } finally {
    warning.mockRestore();
    spy.mockRestore();
  }
});

test('maps English geography ranks without access to the geography tree', () => {
  const spy = jest
    .spyOn(treeRanks, 'getTreeDefinitionItems')
    .mockReturnValue(undefined);
  try {
    const lines = (
      [
        ['Lat', ['latitude1']],
        ['Lon', ['longitude1']],
        ['Country', ['geography', '$Country', 'name']],
        ['State', ['geography', '$State', 'name']],
        ['County', ['geography', '$County', 'name']],
      ] as const
    ).map(([headerName, mappingPath]) => ({
      headerName,
      mappingPath,
      columnOptions: defaultColumnOptions,
    }));
    const [columns] = findLocalityColumnsInDataSet('Locality', lines);
    expect(columns).toEqual({
      'locality.latitude1': 'Lat',
      'locality.longitude1': 'Lon',
      'locality.geography.$country.name': 'Country',
      'locality.geography.$state.name': 'State',
      'locality.geography.$county.name': 'County',
    });
    expect(
      buildGeoLocateData(
        ['38:58:48 N', '95:14:24 W', 'USA', 'Kansas', 'Douglas'],
        lines.map(({ headerName }) => headerName),
        columns
      )
    ).toEqual({
      country: 'USA',
      state: 'Kansas',
      county: 'Douglas',
      points: '38.98|-95.24',
    });
  } finally {
    spy.mockRestore();
  }
});

test('recognizes English rank names with nonstandard rank IDs', () => {
  const [english] = treeRanks.getTreeDefinitions('Geography', 'all');
  const spy = jest.spyOn(treeRanks, 'getTreeDefinitions').mockReturnValue([
    {
      ...english,
      ranks: english.ranks.map((rank) =>
        rank.rankId === 200 ? { ...rank, rankId: 250 } : rank
      ),
    },
  ]);
  try {
    expect(
      geoLocateLevelForPath(['locality', 'geography', '$country', 'name'])
    ).toBe('country');
  } finally {
    spy.mockRestore();
  }
});

test('prefers English rank names when standard rank IDs are occupied', () => {
  const [english] = treeRanks.getTreeDefinitions('Geography', 'all');
  const spy = jest.spyOn(treeRanks, 'getTreeDefinitions').mockReturnValue([
    {
      ...english,
      ranks: english.ranks.map((rank) =>
        rank.rankId === 200
          ? { ...rank, name: 'Province' }
          : rank.rankId === 300
            ? { ...rank, name: 'Country' }
            : rank
      ),
    },
  ]);
  try {
    expect(
      geoLocateLevelForPath(['locality', 'geography', '$country', 'name'])
    ).toBe('country');
  } finally {
    spy.mockRestore();
  }
});
