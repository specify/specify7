import { requireContext } from '../../../tests/helpers';
import { addMissingFields } from '../../DataModel/addMissingFields';
import { tables } from '../../DataModel/tables';
import { formattedEntry } from '../../WbPlanView/mappingHelpers';
import { parseQueryFields, unParseQueryFields } from '../helpers';
import {
  completeQueryFields,
  queryPropertiesEqual,
  reconcileQuery,
} from '../reconcileQuery';

requireContext();

const definition = () =>
  addMissingFields('SpQuery', {
    id: 100,
    version: 1,
    name: 'Query',
    contextTableId: tables.CollectionObject.tableId,
    fields: ['catalognumber', 'remarks'].map((name, position) =>
      addMissingFields('SpQueryField', {
        id: position + 1,
        fieldName: name,
        stringId: `1.collectionobject.${name}`,
        tableList: '1',
        position,
        operStart: 1,
        isDisplay: true,
        startValue: 'Original',
      })
    ),
  });

test('combines independent local and server definition changes with the server version', () => {
  const base = definition();
  const local = {
    ...base,
    name: 'Local name',
    fields: base.fields.map((field, index) =>
      index === 0 ? { ...field, startValue: 'Local filter' } : field
    ),
  };
  const server = {
    ...base,
    remarks: 'Server remarks',
    version: 8,
    fields: base.fields.map((field, index) =>
      index === 1
        ? {
            ...field,
            id: 200,
            version: 9,
            startValue: 'Server filter',
            columnAlias: 'Server alias',
            allowNulls: true,
          }
        : field
    ),
  };
  const result = reconcileQuery(base, local, server);
  expect(result.conflicts).toEqual([]);
  expect(result.definition).toMatchObject({
    name: 'Local name',
    remarks: 'Server remarks',
    version: 8,
  });
  expect(result.definition.fields.map(({ startValue }) => startValue)).toEqual([
    'Local filter',
    'Server filter',
  ]);
  expect(base).toEqual(definition());
  expect(result.definition.fields[1]).toMatchObject({
    id: 200,
    version: 9,
    columnAlias: 'Server alias',
    allowNulls: true,
  });
});

test.each(['local', 'server'] as const)(
  'requires an explicit %s choice for overlapping edits',
  (choice) => {
    const base = definition();
    const local = { ...base, name: 'Local name' };
    const server = {
      ...base,
      name: 'Server name',
      remarks: 'Server remarks',
      version: 8,
    };
    const conflict = reconcileQuery(base, local, server);
    expect(conflict.conflicts).toEqual([
      { path: 'name', local: 'Local name', server: 'Server name' },
    ]);
    const resolved = reconcileQuery(base, local, server, { name: choice });
    expect(resolved.conflicts).toEqual([]);
    expect(resolved.definition).toMatchObject({
      name: choice === 'local' ? 'Local name' : 'Server name',
      remarks: 'Server remarks',
      version: 8,
    });
  }
);

test('does not silently delete a field edited on the server', () => {
  const base = definition();
  const local = { ...base, fields: base.fields.slice(1) };
  const server = {
    ...base,
    version: 8,
    fields: base.fields.map((field) => ({
      ...field,
      startValue: 'Server filter',
    })),
  };
  const result = reconcileQuery(base, local, server);
  expect(result.conflicts).toEqual([
    expect.objectContaining({
      path: 'fields.1.collectionobject.catalogNumber',
      local: undefined,
    }),
  ]);
});

test('an unchanged editor adopts the complete server definition', () => {
  const base = definition();
  const server = { ...base, name: 'Server name', version: 8 };
  const result = reconcileQuery(base, base, server);
  expect(result.conflicts).toEqual([]);
  expect(result.definition.name).toBe('Server name');
});

test('reports whether the merged definition retains local changes', () => {
  const base = definition();
  const server = { ...base, remarks: 'Server remarks', version: 8 };
  expect(reconcileQuery(base, base, server).retainsLocalChanges).toBe(false);
  const local = { ...base, name: 'Local name' };
  expect(reconcileQuery(base, local, server).retainsLocalChanges).toBe(true);
  const conflicting = { ...server, name: 'Server name' };
  expect(
    reconcileQuery(base, local, conflicting, { name: 'server' })
      .retainsLocalChanges
  ).toBe(false);
  expect(
    reconcileQuery(base, local, conflicting, { name: 'local' })
      .retainsLocalChanges
  ).toBe(true);
});

test('merges independent changes to the same field', () => {
  const base = definition();
  const result = reconcileQuery(
    base,
    {
      ...base,
      fields: [
        { ...base.fields[0], startValue: 'Local filter' },
        base.fields[1],
      ],
    },
    {
      ...base,
      fields: [
        { ...base.fields[0], columnAlias: 'Server alias' },
        base.fields[1],
      ],
    }
  );
  expect(result.conflicts).toEqual([]);
  expect(result.definition.fields[0]).toMatchObject({
    startValue: 'Local filter',
    columnAlias: 'Server alias',
  });
});

test('preserves independent formatted columns during refresh', () => {
  const original = definition();
  const fields = unParseQueryFields(
    'CollectionObject',
    ['Default', 'Alternate'].map((fieldFormat, id) => ({
      id,
      mappingPath: [formattedEntry],
      sortType: undefined,
      isDisplay: true,
      filters: [
        {
          type: 'any',
          startValue: '',
          isNot: false,
          isStrict: false,
          fieldFormat,
        },
      ],
    }))
  ).map((field, index) => ({ ...field, id: index + 10 }));
  const base = { ...original, fields };
  const result = reconcileQuery(base, base, base);
  expect(result.conflicts).toEqual([]);
  expect(result.retainsLocalChanges).toBe(false);
  expect(
    result.definition.fields.map(({ id, formatName, position }) => [
      id,
      formatName,
      position,
    ])
  ).toEqual([
    [10, 'Default', 0],
    [11, 'Alternate', 1],
  ]);

  const local = {
    ...base,
    fields: [{ ...fields[0], formatName: 'Third' }, fields[1]],
  };
  const server = {
    ...base,
    fields: [fields[0], { ...fields[1], isDisplay: false }],
  };
  const merged = reconcileQuery(base, local, server);
  expect(merged.conflicts).toEqual([]);
  expect(merged.definition.fields).toMatchObject([
    { id: 10, formatName: 'Third', position: 0 },
    { id: 11, formatName: 'Alternate', isDisplay: false, position: 1 },
  ]);

  const newField = unParseQueryFields('CollectionObject', [
    {
      id: 0,
      mappingPath: [formattedEntry],
      sortType: undefined,
      isDisplay: true,
      filters: [
        {
          type: 'any',
          startValue: '',
          isNot: false,
          isStrict: false,
          fieldFormat: 'Third',
        },
      ],
    },
  ])[0];
  const completed = completeQueryFields(base, [newField, ...fields]);
  expect(completed.map(({ id }) => id)).toEqual([undefined, 10, 11]);
});

test('merges a local deletion with a server insertion without confusing position shifts for edits', () => {
  const base = definition();
  const extra = addMissingFields('SpQueryField', {
    ...base.fields[0],
    id: 3,
    fieldName: 'fieldNumber',
    stringId: '1.collectionobject.fieldNumber',
    position: 1,
  });
  const local = {
    ...base,
    fields: [{ ...base.fields[1], position: 0 }],
  };
  const server = {
    ...base,
    fields: [base.fields[0], extra, { ...base.fields[1], position: 2 }],
  };
  const result = reconcileQuery(base, local, server);
  expect(result.conflicts).toEqual([]);
  expect(result.retainsLocalChanges).toBe(true);
  expect(
    result.definition.fields.map(({ fieldName, position }) => [
      fieldName.toLowerCase(),
      position,
    ])
  ).toEqual([
    ['fieldnumber', 0],
    ['remarks', 1],
  ]);
});

test('merges a local move with a server insertion without a false order conflict', () => {
  const base = definition();
  const extra = addMissingFields('SpQueryField', {
    ...base.fields[0],
    id: 3,
    fieldName: 'fieldNumber',
    stringId: '1.collectionobject.fieldNumber',
    position: 1,
  });
  const local = {
    ...base,
    fields: [
      { ...base.fields[1], position: 0 },
      { ...base.fields[0], position: 1 },
    ],
  };
  const server = {
    ...base,
    fields: [base.fields[0], extra, { ...base.fields[1], position: 2 }],
  };
  const result = reconcileQuery(base, local, server);
  expect(result.conflicts).toEqual([]);
  expect(result.definition.fields.map(({ id }) => id)).toEqual([2, 1, 3]);
  expect(result.definition.fields.map(({ position }) => position)).toEqual([
    0, 1, 2,
  ]);
});

test.each(['local', 'server'] as const)(
  'preserves insertion order when %s fields move',
  (movingSide) => {
    const base = definition();
    const additions = ['fieldNumber', 'age'].map((name, index) =>
      addMissingFields('SpQueryField', {
        ...base.fields[0],
        id: index + 3,
        fieldName: name,
        stringId: `1.collectionobject.${name}`,
      })
    );
    const moved = {
      ...base,
      fields: [
        { ...base.fields[1], position: 0 },
        { ...base.fields[0], position: 1 },
      ],
    };
    const inserted = {
      ...base,
      fields: [base.fields[0], additions[0], base.fields[1], additions[1]].map(
        (field, position) => ({ ...field, position })
      ),
    };
    const result = reconcileQuery(
      base,
      movingSide === 'local' ? moved : inserted,
      movingSide === 'server' ? moved : inserted
    );
    expect(result.conflicts).toEqual([]);
    expect(result.retainsLocalChanges).toBe(true);
    expect(
      result.definition.fields.map(({ fieldName, position }) => [
        fieldName.toLowerCase(),
        position,
      ])
    ).toEqual([
      ['remarks', 0],
      ['catalognumber', 1],
      ['fieldnumber', 2],
      ['age', 3],
    ]);
  }
);

test('merges independent moves while keeping OR filters in one position group', () => {
  const original = definition();
  const base = {
    ...original,
    fields: [
      original.fields[0],
      { ...original.fields[0], id: 10, startValue: 'Second filter' },
      original.fields[1],
      ...['fieldNumber', 'age'].map((name, index) =>
        addMissingFields('SpQueryField', {
          ...original.fields[0],
          id: index + 3,
          fieldName: name,
          stringId: `1.collectionobject.${name}`,
          position: index + 2,
        })
      ),
    ],
  };
  const local = {
    ...base,
    fields: [
      { ...base.fields[2], position: 0 },
      { ...base.fields[0], position: 1 },
      { ...base.fields[1], position: 1 },
      ...base.fields.slice(3),
    ],
  };
  const server = {
    ...base,
    fields: [
      ...base.fields.slice(0, 3),
      { ...base.fields[4], position: 2 },
      { ...base.fields[3], position: 3 },
    ],
  };
  const result = reconcileQuery(base, local, server);
  expect(result.conflicts).toEqual([]);
  expect(
    result.definition.fields.map(({ id, position }) => [id, position])
  ).toEqual([
    [2, 0],
    [1, 1],
    [10, 1],
    [4, 2],
    [3, 3],
  ]);
});

test.each(['local', 'server'] as const)(
  'reports incompatible field moves and applies the %s order',
  (choice) => {
    const original = definition();
    const base = {
      ...original,
      fields: [
        ...original.fields,
        ...['fieldNumber', 'age'].map((name, index) =>
          addMissingFields('SpQueryField', {
            ...original.fields[0],
            id: index + 3,
            fieldName: name,
            stringId: `1.collectionobject.${name}`,
            position: index + 2,
          })
        ),
      ],
    };
    const order = (indices: number[]) =>
      indices.map((index, position) => ({ ...base.fields[index], position }));
    const local = { ...base, fields: order([1, 0, 2, 3]) };
    const extra = addMissingFields('SpQueryField', {
      ...base.fields[0],
      id: 5,
      fieldName: 'accessionNumber',
      stringId: '1.collectionobject.accessionNumber',
    });
    const server = {
      ...base,
      fields: [base.fields[0], extra, ...order([2, 3, 1])].map(
        (field, position) => ({ ...field, position })
      ),
    };
    expect(reconcileQuery(base, local, server).conflicts).toEqual([
      expect.objectContaining({ path: 'fields.order' }),
    ]);
    const result = reconcileQuery(base, local, server, {
      'fields.order': choice,
    });
    expect(result.conflicts).toEqual([]);
    expect(result.definition.fields.map(({ id }) => id)).toEqual(
      choice === 'local' ? [2, 1, 5, 3, 4] : [1, 5, 3, 4, 2]
    );
    expect(result.definition.fields.map(({ position }) => position)).toEqual([
      0, 1, 2, 3, 4,
    ]);
  }
);

test('preserves each OR filter identity when the first saved filter is Any', () => {
  const base = definition();
  const anyFilter = {
    ...base.fields[0],
    id: 101,
    version: 4,
    columnAlias: 'Any filter metadata',
    position: 0,
    operStart: 8,
    startValue: '',
  };
  const savedFilter = {
    ...base.fields[0],
    id: 102,
    version: 7,
    columnAlias: 'OR filter metadata',
    position: 1,
    operStart: 1,
    startValue: 'Original',
  };
  const query = {
    ...base,
    fields: [anyFilter, savedFilter, base.fields[1]],
  };
  const parsed = parseQueryFields(query.fields);
  const edited = parsed.map((field, index) =>
    index === 0
      ? {
          ...field,
          filters: field.filters.map((filter, filterIndex) =>
            filterIndex === 1
              ? { ...filter, startValue: 'Edited OR filter' }
              : filter
          ),
        }
      : field
  );
  const serialized = completeQueryFields(
    query,
    unParseQueryFields('CollectionObject', edited)
  );

  expect(serialized[0]).toMatchObject({
    id: 102,
    version: 7,
    columnAlias: 'OR filter metadata',
    startValue: 'Edited OR filter',
  });
  expect(serialized.map(({ id }) => id)).not.toContain(101);

  const result = reconcileQuery(query, { ...query, fields: serialized }, query);
  expect(result.conflicts).toEqual([]);
  expect(result.definition.fields[0]).toMatchObject({
    id: 102,
    version: 7,
    columnAlias: 'OR filter metadata',
    startValue: 'Edited OR filter',
  });
  expect(result.definition.fields.map(({ id }) => id)).not.toContain(101);

  const withNewFilter = reconcileQuery(
    query,
    {
      ...query,
      fields: [
        { ...savedFilter, id: -1, position: 0, startValue: 'New filter' },
        savedFilter,
        base.fields[1],
      ],
    },
    query
  );
  expect(withNewFilter.conflicts).toEqual([]);
  expect(withNewFilter.definition.fields[0].id).toBeUndefined();
  expect(withNewFilter.definition.fields[1]).toMatchObject({
    id: 102,
    version: 7,
  });
});

test('preserves surviving OR filter identities when a local filter is removed', () => {
  const base = definition();
  const query = {
    ...base,
    fields: [
      { ...base.fields[0], id: 101, version: 4, position: 0 },
      {
        ...base.fields[0],
        id: 102,
        version: 7,
        position: 1,
        startValue: 'Two',
      },
      {
        ...base.fields[0],
        id: 103,
        version: 8,
        position: 2,
        startValue: 'Three',
      },
      base.fields[1],
    ],
  };
  const local = { ...query, fields: query.fields.slice(1) };
  const result = reconcileQuery(query, local, query);

  expect(result.conflicts).toEqual([]);
  expect(result.definition.fields.slice(0, 2)).toMatchObject([
    { id: 102, version: 7, startValue: 'Two' },
    { id: 103, version: 8, startValue: 'Three' },
  ]);
});

test.each(['local', 'server'] as const)(
  'resolves conflicting OR filters together (%s)',
  (choice) => {
    const base = definition();
    const path = 'fields.1.collectionobject.catalogNumber';
    const original = base.fields[0];
    const local = {
      ...base,
      fields: [
        original,
        { ...original, id: 3, startValue: 'Local OR filter', isDisplay: false },
        base.fields[1],
      ],
    };
    const server = {
      ...base,
      fields: [{ ...original, startValue: 'Server filter' }, base.fields[1]],
    };
    expect(reconcileQuery(base, local, server).conflicts).toEqual([
      expect.objectContaining({ path }),
    ]);
    const result = reconcileQuery(base, local, server, { [path]: choice });
    expect(result.conflicts).toEqual([]);
    expect(
      result.definition.fields.map(({ startValue }) => startValue)
    ).toEqual(
      choice === 'local'
        ? ['Original', 'Local OR filter', 'Original']
        : ['Server filter', 'Original']
    );
  }
);

test('server metadata and unset boolean defaults do not mark query properties dirty', () => {
  const base = definition();
  expect(
    queryPropertiesEqual(base, {
      ...base,
      version: 8,
      selectDistinct: false,
      searchSynonymy: false,
      smushed: false,
    })
  ).toBe(true);
  expect(queryPropertiesEqual(base, { ...base, selectDistinct: true })).toBe(
    false
  );
  expect(queryPropertiesEqual(base, { ...base, searchSynonymy: true })).toBe(
    false
  );
});
