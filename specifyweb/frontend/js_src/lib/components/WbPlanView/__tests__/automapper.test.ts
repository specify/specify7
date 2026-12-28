import { requireContext } from '../../../tests/helpers';
import { theories } from '../../../tests/utils';
import type { RA } from '../../../utils/types';
import { localized } from '../../../utils/types';
import { tables } from '../../DataModel/tables';
import * as treeRanks from '../../InitialContext/treeRanks';
import type { AutoMapperResults } from '../autoMapper';
import {
  type AutoMapperConstructorParameters,
  AutoMapper as AutoMapperConstructor,
  circularTables,
} from '../autoMapper';

requireContext();

test('finds shortcuts within the selected starting path', () => {
  const results = new AutoMapperConstructor({
    headers: ['determiner'],
    baseTableName: 'CollectionObject',
    startingTable: 'Determination',
    path: ['determinations', '#1'],
    scope: 'suggestion',
    getMappedFields: () => [],
  }).map();

  expect(results.determiner).toContainEqual([
    'determinations',
    '#1',
    'determiner',
    'lastName',
  ]);
});

test.each([false, true])(
  'deduplicates shortcut and field suggestions when the first index is occupied: %s',
  (occupied) => {
    const headers = ['Determiner Last Name', 'Determiner Last'];
    const results = new AutoMapperConstructor({
      headers,
      baseTableName: 'CollectionObject',
      startingTable: 'Determination',
      path: ['determinations', '#1'],
      pathOffset: 1,
      scope: 'suggestion',
      getMappedFields: (path) =>
        occupied && path[1] === '#1' ? ['lastName'] : [],
    }).map();

    headers.forEach((header) => {
      expect(results[header]).toEqual([
        ['determinations', occupied ? '#2' : '#1', 'determiner', 'lastName'],
      ]);
    });
  }
);

theories(
  function AutoMapper(
    parameters: AutoMapperConstructorParameters
  ): AutoMapperResults {
    return new AutoMapperConstructor(parameters).map();
  },
  [
    {
      in: [
        {
          getMappedFields: (): RA<string> => [],
          headers: [
            'BMSM No.',
            /**
             * TODO: The tests are mapping these Taxon headers to Component
             * over Determination. The issue is not happening within the
             * application
             *
             */
            /*
             * 'Class',
             * 'Superfamily',
             * 'Family',
             * 'Genus',
             * 'Subgenus',
             * 'Species',
             * 'Subspecies',
             * 'Species Author',
             * 'Subspecies Author',
             */
            'Who ID First Name',
            'Determiner 1 Title',
            'Determiner 1 First Name',
            'Determiner 1 Middle Initial',
            'Determiner 1 Last Name',
            'Determination Date Verbatim',
            'Determination Date',
            'Determination Status',
            'Country',
            'State/Prov/Pref',
            'Region',
            'Site',
            'Sea Basin',
            'Continent/Ocean',
            'Date Collected',
            'Start Date Collected',
            'End Date Collected',
            'Collection Method',
            'Verbatim Collecting method',
            'No. of Specimens',
            'Live?',
            'W/Operc',
            'Lot Description',
            'Prep Type 1',
            '- Paired valves',
            'for bivalves - Single valves',
            'Habitat',
            'Min Depth (M)',
            'Max Depth (M)',
            'Fossil?',
            'Stratum',
            'Sex / Age',
            'Lot Status',
            'Accession No.',
            'Original Label',
            'Remarks',
            'Processed by',
            'Cataloged by',
            'DateCataloged',
            'Latitude1',
            'Latitude2',
            'Longitude1',
            'Longitude2',
            'Lat Long Type',
            'Station No.',
            'Checked by',
            'Label Printed',
            'Not for publication on Web',
            'Realm',
            'Estimated',
            'Collected Verbatim',
            'Collector 1 Title',
            'Collector 1 First Name',
            'Collector 1 Middle Initial',
            'Collector 1 Last Name',
            'Collector 2 Title',
            'Collector 2 First Name',
            'Collector 2 Middle Initial',
            'Collector 2 Last name',
            'Collector 3 Title',
            'Collector 3 First Name',
            'Collector 3 Middle Initial',
            'Collector 3 Last Name',
            'Collector 4 Title',
            'Collector 4 First Name',
            'Collector 4 Middle Initial',
            'Collector 4 Last Name',
          ],
          baseTableName: 'CollectionObject',
          scope: 'autoMapper',
        },
      ],
      out: {
        'Cataloged by': [['cataloger', 'lastName']],
        'Date Collected': [['collectingEvent', 'startDate']],
        'Collection Method': [['collectingEvent', 'method']],
        'Determination Date': [['determinations', '#1', 'determinedDate']],
        'Determination Status': [['determinations', '#1', 'typeStatusName']],
        'Max Depth (M)': [['collectingEvent', 'locality', 'maxElevation']],
        'Min Depth (M)': [['collectingEvent', 'locality', 'minElevation']],
        'Who ID First Name': [
          ['determinations', '#1', 'determiner', 'firstName'],
        ],
        'Determiner 1 First Name': [
          ['determinations', '#2', 'determiner', 'firstName'],
        ],
        'Determiner 1 Last Name': [
          ['determinations', '#1', 'determiner', 'lastName'],
        ],
        'Determiner 1 Middle Initial': [
          ['determinations', '#1', 'determiner', 'middleInitial'],
        ],
        'Determiner 1 Title': [['determinations', '#1', 'determiner', 'title']],
        'Collector 1 First Name': [
          ['collectingEvent', 'collectors', '#1', 'agent', 'firstName'],
        ],
        'Collector 2 First Name': [
          ['collectingEvent', 'collectors', '#2', 'agent', 'firstName'],
        ],
        'Collector 3 First Name': [
          ['collectingEvent', 'collectors', '#3', 'agent', 'firstName'],
        ],
        'Collector 4 First Name': [
          ['collectingEvent', 'collectors', '#4', 'agent', 'firstName'],
        ],
        'Collector 1 Last Name': [
          ['collectingEvent', 'collectors', '#1', 'agent', 'lastName'],
        ],
        'Collector 2 Last name': [
          ['collectingEvent', 'collectors', '#2', 'agent', 'lastName'],
        ],
        'Collector 3 Last Name': [
          ['collectingEvent', 'collectors', '#3', 'agent', 'lastName'],
        ],
        'Collector 4 Last Name': [
          ['collectingEvent', 'collectors', '#4', 'agent', 'lastName'],
        ],
        'Collector 1 Middle Initial': [
          ['collectingEvent', 'collectors', '#1', 'agent', 'middleInitial'],
        ],
        'Collector 2 Middle Initial': [
          ['collectingEvent', 'collectors', '#2', 'agent', 'middleInitial'],
        ],
        'Collector 3 Middle Initial': [
          ['collectingEvent', 'collectors', '#3', 'agent', 'middleInitial'],
        ],
        'Collector 4 Middle Initial': [
          ['collectingEvent', 'collectors', '#4', 'agent', 'middleInitial'],
        ],
        'Collector 1 Title': [
          ['collectingEvent', 'collectors', '#1', 'agent', 'title'],
        ],
        'Collector 2 Title': [
          ['collectingEvent', 'collectors', '#2', 'agent', 'title'],
        ],
        'Collector 3 Title': [
          ['collectingEvent', 'collectors', '#3', 'agent', 'title'],
        ],
        'Collector 4 Title': [
          ['collectingEvent', 'collectors', '#4', 'agent', 'title'],
        ],
        'Accession No.': [['accession', 'accessionNumber']],
        'Lat Long Type': [['collectingEvent', 'locality', 'latLongType']],
        Latitude1: [['collectingEvent', 'locality', 'latitude1']],
        Latitude2: [['collectingEvent', 'locality', 'latitude2']],
        Longitude1: [['collectingEvent', 'locality', 'longitude1']],
        Longitude2: [['collectingEvent', 'locality', 'longitude2']],
        /*
         * Class: [['determinations', '#1', 'taxon', '$Class', 'name']],
         * Family: [['determinations', '#1', 'taxon', '$Family', 'name']],
         * Genus: [['determinations', '#1', 'taxon', '$Genus', 'name']],
         * Subgenus: [['determinations', '#1', 'taxon', '$Subgenus', 'name']],
         * 'Species Author': [
         *   ['determinations', '#1', 'taxon', '$Species', 'author'],
         * ],
         * Species: [['determinations', '#1', 'taxon', '$Species', 'name']],
         * 'Subspecies Author': [
         *   ['determinations', '#1', 'taxon', '$Subspecies', 'author'],
         * ],
         * Subspecies: [['determinations', '#1', 'taxon', '$Subspecies', 'name']],
         */
        'Prep Type 1': [['preparations', '#1', 'prepType', 'name']],
        Country: [
          ['collectingEvent', 'locality', 'geography', '$Country', 'name'],
        ],
      },
    },
  ]
);

test('circular tables are calculated correctly', () =>
  expect(circularTables()).toMatchInlineSnapshot(`
[
  "[table Agent]",
  "[table Container]",
  "[table Geography]",
  "[table GeographyTreeDefItem]",
  "[table GeologicTimePeriod]",
  "[table GeologicTimePeriodTreeDefItem]",
  "[table LithoStrat]",
  "[table LithoStratTreeDefItem]",
  "[table ReferenceWork]",
  "[table Storage]",
  "[table StorageTreeDefItem]",
  "[table Taxon]",
  "[table TaxonTreeDefItem]",
  "[table TectonicUnit]",
  "[table TectonicUnitTreeDefItem]",
]
`));

const mockTreeRanks = (
  treeTable: 'Geography' | 'Taxon',
  rankNames: RA<string>
) => {
  const getItems = treeRanks.getTreeDefinitionItems;
  return jest
    .spyOn(treeRanks, 'getTreeDefinitionItems')
    .mockImplementation((tableName, includeRoot, definitionId) => {
      const ranks = getItems(tableName, includeRoot, definitionId);
      return tableName === treeTable && ranks !== undefined
        ? rankNames.map((name, index) => ({ ...ranks[index], name }))
        : ranks;
    });
};

test.each([
  ['Geography', 'Région'],
  ['Taxon', 'Famille'],
  ['Storage', 'Schränke'],
] as const)('maps localized %s rank headers', (tableName, rankName) => {
  const getItems = treeRanks.getTreeDefinitionItems;
  const spy = jest
    .spyOn(treeRanks, 'getTreeDefinitionItems')
    .mockImplementation((name, includeRoot, definitionId) => {
      const ranks = getItems(name, includeRoot, definitionId);
      return name === tableName && ranks !== undefined
        ? ranks.map((rank, index) =>
            index === 0 ? { ...rank, name: rankName } : rank
          )
        : ranks;
    });
  const fieldLabel = jest.replaceProperty(
    tables[tableName].strictGetField('name'),
    'label',
    localized('Nom')
  );
  try {
    const results = new AutoMapperConstructor({
      headers: [rankName],
      baseTableName: tableName,
      getMappedFields: () => [],
    }).map();
    expect(results[rankName]).toEqual([[`$${rankName}`, 'name']]);
  } finally {
    fieldLabel.restore();
    spy.mockRestore();
  }
});

test('maps a numbered rank header only to the exact rank', () => {
  const spy = mockTreeRanks('Geography', ['Level 1', 'Level 2']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Level 2'],
      baseTableName: 'Geography',
      getMappedFields: () => [],
    }).map();
    expect(results['Level 2']).toEqual([['$Level 2', 'name']]);
  } finally {
    spy.mockRestore();
  }
});

test('does not duplicate exact tree-rank suggestions through fallback', () => {
  const spy = mockTreeRanks('Taxon', ['Kingdom']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Kingdom'],
      baseTableName: 'CollectionObject',
      startingTable: 'Taxon',
      path: ['determinations', '#1', 'taxon'],
      pathOffset: 2,
      scope: 'suggestion',
      getMappedFields: () => [],
    }).map();
    expect(results.Kingdom).toEqual([
      ['determinations', '#1', 'taxon', '$Kingdom', 'name'],
    ]);
  } finally {
    spy.mockRestore();
  }
});

test('maps duplicate rank names when they produce the same path', () => {
  const spy = mockTreeRanks('Taxon', ['Species', 'Species']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Species', 'Species Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.Species).toEqual([['$Species', 'name']]);
    expect(results['Species Author']).toEqual([['$Species', 'author']]);

    const compactResults = new AutoMapperConstructor({
      headers: ['SpeciesAuthor'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(compactResults.SpeciesAuthor).toEqual([['$Species', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test.each([false, true])(
  'does not duplicate spaced rank-field suggestions with an occupied index: %s',
  (occupied) => {
    const spy = mockTreeRanks('Taxon', ['Species', 'Species']);
    try {
      const results = new AutoMapperConstructor({
        headers: ['Species Author', 'Species Author (2)'],
        baseTableName: 'CollectionObject',
        startingTable: 'Taxon',
        path: ['determinations', '#1', 'taxon'],
        pathOffset: 2,
        scope: 'suggestion',
        getMappedFields: (path) =>
          occupied && path[1] === '#1' ? ['author'] : [],
      }).map();
      const expectedPath = [
        'determinations',
        occupied ? '#2' : '#1',
        'taxon',
        '$Species',
        'author',
      ];
      expect(results['Species Author']).toEqual([expectedPath]);
      expect(results['Species Author (2)']).toEqual([expectedPath]);
    } finally {
      spy.mockRestore();
    }
  }
);

test('keeps distinct rank paths ambiguous in suggestion scope', () => {
  const spy = mockTreeRanks('Taxon', ['Species', 'Species-', 'Species']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Species Author'],
      baseTableName: 'CollectionObject',
      startingTable: 'Taxon',
      path: ['determinations', '#1', 'taxon'],
      pathOffset: 2,
      scope: 'suggestion',
      getMappedFields: () => [],
    }).map();
    expect(results['Species Author']).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test('prefers a literal ordinal header over its interpreted rank', () => {
  const spy = mockTreeRanks('Geography', ['Level 1', '1st Level']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['1st Level'],
      baseTableName: 'Geography',
      getMappedFields: () => [],
    }).map();
    expect(results['1st Level']).toEqual([['$1st Level', 'name']]);
  } finally {
    spy.mockRestore();
  }
});

test('interprets ordinal headers when no literal rank exists', () => {
  const spy = mockTreeRanks('Geography', ['Level 1', 'Level 2']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['1st Level', '2nd Level'],
      baseTableName: 'Geography',
      getMappedFields: () => [],
    }).map();
    expect(results['1st Level']).toEqual([['$Level 1', 'name']]);
    expect(results['2nd Level']).toEqual([['$Level 2', 'name']]);
  } finally {
    spy.mockRestore();
  }
});

test.each([
  ['1st-Level', '1st Level', 'Level 1'],
  ['Level-1', 'Level 1'],
])('rejects ambiguous literal or interpreted ordinal ranks', (...rankNames) => {
  const spy = mockTreeRanks('Geography', rankNames);
  try {
    const results = new AutoMapperConstructor({
      headers: ['1st Level'],
      baseTableName: 'Geography',
      getMappedFields: () => [],
    }).map();
    expect(results['1st Level']).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test('leaves a header unmapped when it cannot distinguish numbered ranks', () => {
  const spy = mockTreeRanks('Geography', ['Level 1', 'Level 2']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Level'],
      baseTableName: 'Geography',
      getMappedFields: () => [],
    }).map();
    expect(results.Level).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test.each(['Level 2 Author', 'Level2Author', 'Level (unranked) 2 Author'])(
  'matches numbered rank-and-field headers without losing digits: %s',
  (header) => {
    const spy = mockTreeRanks('Taxon', ['Level', 'Level 2']);
    try {
      const results = new AutoMapperConstructor({
        headers: [header],
        baseTableName: 'Taxon',
        getMappedFields: () => [],
      }).map();
      expect(results[header]).toEqual([['$Level 2', 'author']]);
    } finally {
      spy.mockRestore();
    }
  }
);

test('removes unmatched numeric rank suffixes when the rank is unique', () => {
  const spy = mockTreeRanks('Taxon', ['Level']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Level 3 Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['Level 3 Author']).toEqual([['$Level', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test('does not remove unmatched numeric suffixes for ambiguous ranks', () => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Division 2 Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['Division 2 Author']).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test('prefers a literal ordinal rank-and-field header', () => {
  const spy = mockTreeRanks('Taxon', ['Level 1', '1st Level']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['1st Level Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['1st Level Author']).toEqual([['$1st Level', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test('leaves rank headers unmapped when their comparison is ambiguous', () => {
  const spy = mockTreeRanks('Geography', ['Level-1', 'Level 1']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Level 1'],
      baseTableName: 'Geography',
      getMappedFields: () => [],
    }).map();
    expect(results['Level 1']).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test('maps exact rank names even when reciprocal synonyms overlap', () => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Division', 'Division Author', 'DivisionAuthor', 'Phylum'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.Division).toEqual([['$Division', 'name']]);
    expect(results['Division Author']).toEqual([['$Division', 'author']]);
    expect(results.DivisionAuthor).toBeUndefined();
    expect(results.Phylum).toEqual([['$Phylum', 'name']]);
  } finally {
    spy.mockRestore();
  }
});

test('does not duplicate compact rank-and-field suggestions', () => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['DivisionAuthor', 'PhylumAuthor'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
      scope: 'suggestion',
    }).map();
    expect(results.DivisionAuthor).toEqual([['$Division', 'author']]);
    expect(results.PhylumAuthor).toEqual([['$Phylum', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test('does not suppress a compact header for another rank synonym', () => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['DivisionAuthor', 'Phylum Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.DivisionAuthor).toEqual([['$Division', 'author']]);
    expect(results['Phylum Author']).toEqual([['$Phylum', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test('suppresses compact headers when a spaced primary-rank header is present', () => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['DivisionAuthor', 'Division Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.DivisionAuthor).toBeUndefined();
    expect(results['Division Author']).toEqual([['$Division', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test.each([
  ['DivisionAuthor', 'Division Author'],
  ['Division Author', 'DivisionAuthor'],
])('maps the spaced header first on to-many paths: %s, %s', (...headers) => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers,
      baseTableName: 'CollectionObject',
      startingTable: 'Taxon',
      path: ['determinations', '#1', 'taxon'],
      pathOffset: 2,
      getMappedFields: () => [],
    }).map();
    expect(results['Division Author']).toEqual([
      ['determinations', '#1', 'taxon', '$Division', 'author'],
    ]);
    expect(results.DivisionAuthor).toEqual([
      ['determinations', '#2', 'taxon', '$Division', 'author'],
    ]);
  } finally {
    spy.mockRestore();
  }
});

test.each([
  ['FamilyAuthor', 'Family Author'],
  ['Family Author', 'FamilyAuthor'],
])(
  'does not suppress a compact header for an ambiguous spaced sibling: %s, %s',
  (...headers) => {
    const spy = mockTreeRanks('Taxon', ['Family']);
    const remarksLabel = jest.replaceProperty(
      tables.Taxon.strictGetField('remarks'),
      'label',
      localized('Author')
    );
    try {
      const results = new AutoMapperConstructor({
        headers,
        baseTableName: 'Taxon',
        getMappedFields: () => [],
      }).map();
      expect(results.FamilyAuthor).toEqual([['$Family', 'author']]);
      expect(results['Family Author']).toBeUndefined();
    } finally {
      remarksLabel.restore();
      spy.mockRestore();
    }
  }
);

test('does not suppress a compact header for a literal rank name', () => {
  const spy = mockTreeRanks('Taxon', [
    'Kingdom',
    'Division',
    'Phylum',
    'Division Auteur',
  ]);
  const authorLabel = jest.replaceProperty(
    tables.Taxon.strictGetField('author'),
    'label',
    localized('Auteur')
  );
  try {
    const results = new AutoMapperConstructor({
      headers: ['DivisionAuthor', 'Division Auteur'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.DivisionAuthor).toEqual([['$Division', 'author']]);
    expect(results['Division Auteur']).toEqual([['$Division Auteur', 'name']]);
  } finally {
    authorLabel.restore();
    spy.mockRestore();
  }
});

test('continues to map unique rank synonyms and their fields', () => {
  const spy = mockTreeRanks('Taxon', ['Division']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Phylum', 'Phylum Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.Phylum).toEqual([['$Division', 'name']]);
    expect(results['Phylum Author']).toEqual([['$Division', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test.each([
  ['SuperFamily', 'Super Family'],
  ['Super Family', 'SuperFamily'],
])('prefers a spaced rank and field match across ranks', (...rankNames) => {
  const spy = mockTreeRanks('Taxon', rankNames);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Super Family Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['Super Family Author']).toEqual([
      ['$Super Family', 'author'],
    ]);
  } finally {
    spy.mockRestore();
  }
});

test('prefers a spaced rank and field match over a compact rank name', () => {
  const spy = mockTreeRanks('Taxon', ['FamilyAuthor', 'Family']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Family Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['Family Author']).toEqual([['$Family', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test('leaves spaced rank-and-field headers unmapped when paths compete', () => {
  const spy = mockTreeRanks('Taxon', ['Family']);
  const authorLabel = jest.replaceProperty(
    tables.Taxon.strictGetField('author'),
    'label',
    localized('Name')
  );
  try {
    const results = new AutoMapperConstructor({
      headers: ['Family Name'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['Family Name']).toBeUndefined();
  } finally {
    authorLabel.restore();
    spy.mockRestore();
  }
});

test('prefers a literal bare rank over a competing spaced rank-and-field match', () => {
  const spy = mockTreeRanks('Taxon', ['Family', 'Family Author']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Family Author'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['Family Author']).toEqual([['$Family Author', 'name']]);
  } finally {
    spy.mockRestore();
  }
});

test.each(['autoMapper', 'suggestion'] as const)(
  'prefers a literal rank over compact rank-and-field inference in %s',
  (scope) => {
    const spy = mockTreeRanks('Taxon', ['Family', 'FamilyAuthor (1)', 'Genus']);
    try {
      const results = new AutoMapperConstructor({
        headers: ['FamilyAuthor (1)', 'GenusAuthor'],
        baseTableName: 'Taxon',
        scope,
        getMappedFields: () => [],
      }).map();
      expect(results['FamilyAuthor (1)']).toEqual([
        ['$FamilyAuthor (1)', 'name'],
      ]);
      expect(results.GenusAuthor).toEqual([['$Genus', 'author']]);
    } finally {
      spy.mockRestore();
    }
  }
);

test('does not compact-map a header with ambiguous literal ranks', () => {
  const spy = mockTreeRanks('Taxon', [
    'Family',
    'FamilyAuthor (1)',
    'FamilyAuthor-1',
  ]);
  try {
    const results = new AutoMapperConstructor({
      headers: ['FamilyAuthor (1)'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results['FamilyAuthor (1)']).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test('leaves ambiguous compact rank and field matches unmapped', () => {
  const spy = mockTreeRanks('Taxon', ['SuperFamily', 'Super Family', 'Genus']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['SuperFamilyAuthor', 'GenusAuthor'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.SuperFamilyAuthor).toBeUndefined();
    expect(results.GenusAuthor).toEqual([['$Genus', 'author']]);
  } finally {
    spy.mockRestore();
  }
});

test('rejects compact matches that resolve to different fields', () => {
  const spy = mockTreeRanks('Taxon', ['Genus', 'GenusCommon']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['GenusCommonName'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.GenusCommonName).toBeUndefined();
  } finally {
    spy.mockRestore();
  }
});

test('rejects duplicate normalized primary names despite reciprocal synonyms', () => {
  const spy = mockTreeRanks('Taxon', ['Division', 'Division-', 'Phylum']);
  try {
    const results = new AutoMapperConstructor({
      headers: ['Division', 'Division Author', 'Phylum'],
      baseTableName: 'Taxon',
      getMappedFields: () => [],
    }).map();
    expect(results.Division).toBeUndefined();
    expect(results['Division Author']).toBeUndefined();
    expect(results.Phylum).toEqual([['$Phylum', 'name']]);
  } finally {
    spy.mockRestore();
  }
});
