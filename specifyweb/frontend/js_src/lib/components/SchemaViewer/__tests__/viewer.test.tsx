import type { queries } from '@testing-library/react';
import { act, within } from '@testing-library/react';
import React from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { schemaText } from '../../../localization/schema';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { genericTables } from '../../DataModel/tables';
import { SchemaViewer } from '../index';

requireContext();

type Viewer = ReturnType<typeof mount<typeof queries>> & {
  readonly router: ReturnType<typeof createMemoryRouter>;
};

const openViewer = (hash = ''): Viewer => {
  const router = createMemoryRouter(
    [{ path: '/specify/data-model/', element: <SchemaViewer /> }],
    { initialEntries: [`/specify/data-model/${hash}`] }
  );
  const viewer = mount(<RouterProvider router={router} />);
  return { ...viewer, router };
};

test('only the directory mounts on entry and counts exclude relationships', async () => {
  const { getByRole, queryByRole, user, router } = openViewer();
  const table = genericTables.CollectionObject;
  const directory = within(getByRole('table'));
  const row = directory.getByRole('row', { name: /^CollectionObject /u });
  const cells = within(row).getAllByRole('cell');
  const [relationshipCount, fieldCount] = Array.from(cells).reverse();
  expect(fieldCount).toHaveTextContent(String(table.literalFields.length));
  expect(relationshipCount).toHaveTextContent(
    String(table.relationships.length)
  );
  expect(
    getByRole('link', { name: schemaText.downloadAsJson() })
  ).toHaveAttribute('download');
  await user.click(row);
  expect(queryByRole('table')).not.toBeInTheDocument();
  expect(router.state.location.hash).toBe('#collectionobject');
  const tabs = within(getByRole('navigation', { name: table.name }));
  await user.click(tabs.getByRole('link', { name: /^Fields/u }));
  expect(within(getByRole('rowgroup')).getAllByRole('row')).toHaveLength(
    table.literalFields.length
  );
  await user.click(tabs.getByRole('link', { name: /^Relationships/u }));
  expect(within(getByRole('rowgroup')).getAllByRole('row')).toHaveLength(
    table.relationships.length
  );
});

test('overview lists searchable fields alongside the relationship map and links to field details', async () => {
  const { getByRole, user, router } = openViewer('#collectionobject');
  const fields = within(getByRole('region', { name: schemaText.fields() }));
  const { literalFields } = genericTables.CollectionObject;
  expect(fields.getAllByRole('link')).toHaveLength(literalFields.length);

  await user.click(
    fields.getByRole('searchbox', {
      name: commonText.searchFor({ resource: schemaText.fields() }),
    })
  );
  await user.paste('catalogNumber');
  expect(fields.getAllByRole('link').length).toBeLessThan(literalFields.length);
  expect(getByRole('link', { name: 'determinations' })).toHaveAttribute(
    'href',
    '#collectionobject/relationships/determinations'
  );
  await user.click(fields.getByRole('link', { name: /^catalogNumber\b/u }));
  const id = '#collectionobject/fields/catalogNumber';
  expect(router.state.location.hash).toBe(id);
  expect(
    within(getByRole('table')).getByRole('link', { current: 'location' })
  ).toHaveAttribute('href', id);
});

test.each([
  ['CollectionObject', 'determinations', schemaText.oneToMany(), '1 → ∞'],
  ['CollectionObject', 'accession', schemaText.manyToOne(), '∞ → 1'],
  ['CollectionObject', 'cojo', schemaText.oneToOne(), '1 → 1'],
  ['AutoNumberingScheme', 'collections', schemaText.manyToMany(), '∞ → ∞'],
  ['Locality', 'geoCoordDetails', schemaText.zeroToOne(), '1 → 0..1'],
])(
  'the map shows the relationship direction for %s.%s',
  (table, name, type, marker) => {
    const { getByRole } = openViewer(`#${table}`);
    const map = getByRole('region', { name: schemaText.relationships() });
    const row = within(map)
      .getAllByRole('listitem')
      .find((item) => within(item).queryByRole('link', { name }) !== null)!;
    expect(row).toHaveTextContent(type);
    expect(within(row).getByText(marker)).toHaveAttribute(
      'aria-hidden',
      'true'
    );
  }
);

test('map links select a relationship and support Back and Forward to the related table', async () => {
  const { getByRole, queryByRole, user, router } =
    openViewer('#CollectionObject');
  const id = '#collectionobject/relationships/determinations';
  await user.click(getByRole('link', { name: 'determinations' }));
  expect(
    within(getByRole('table')).getByRole('link', { current: 'location' })
  ).toHaveAttribute('href', id);
  await user.click(
    within(getByRole('row', { name: /^determinations /u })).getByRole('link', {
      name: 'Determination',
    })
  );
  expect(router.state.location.hash).toBe('#determination');
  await act(async () => router.navigate(-1));
  expect(
    within(getByRole('table')).getByRole('link', { current: 'location' })
  ).toHaveAttribute('href', id);
  await act(async () => router.navigate(1));
  expect(router.state.location.hash).toBe('#determination');
  expect(queryByRole('table')).not.toBeInTheDocument();
});

test.each([
  ['fields', 'catalogNumber'],
  ['relationships', 'determinations'],
])('only the selected row shows the selected name in %s', (section, name) => {
  const { getByRole, getByText } = openViewer(
    `#collectionobject/${section}/${name}`
  );
  // Check for duplicate text anywhere, including outside the linked row.
  expect(getByText(name, { suggest: false })).toBe(
    within(getByRole('table')).getByRole('link', { current: 'location' })
  );
});

test('global field search reveals a deep link even when local filters exclude it', async () => {
  const { getByRole, queryByRole, user } = openViewer(
    '#collectionobject/fields'
  );
  const globalSearch = getByRole('searchbox', {
    name: schemaText.searchSchema(),
  });
  const name = commonText.searchFor({ resource: schemaText.fields() });
  await user.click(getByRole('searchbox', { name }));
  await user.paste('no such field');
  expect(queryByRole('table')).not.toBeInTheDocument();
  await user.click(globalSearch);
  await user.paste('CollectionObject catalogNumber');
  await user.keyboard('{Enter}');
  expect(
    within(getByRole('table')).getByRole('link', { current: 'location' })
  ).toHaveAttribute('href', '#collectionobject/fields/catalogNumber');
  expect(globalSearch).toHaveValue('CollectionObject catalogNumber');
  await user.click(getByRole('link', { name: /^Fields/u }));
  expect(getByRole('searchbox', { name })).toHaveValue('no such field');
});

test('full schema is opt-in and uses native tables without sortable grids', async () => {
  const { getByRole, queryByRole, user } = openViewer('#taxon');
  expect(queryByRole('article')).not.toBeInTheDocument();
  await user.click(getByRole('link', { name: schemaText.fullSchema() }));
  const documentView = within(getByRole('article'));
  const tables = documentView.getAllByRole('table', { hidden: true });
  const details = 2 * Object.keys(genericTables).length;
  expect(tables).toHaveLength(1 + details);
  expect(tables.every((table) => table.tagName === 'TABLE')).toBe(true);
  const [column] = within(tables[0]).getAllByRole('columnheader');
  expect(within(column).queryByRole('button')).not.toBeInTheDocument();
});

test('dependency filters apply only to the selected relationships', async () => {
  const { getByRole, user } = openViewer('#collectionobject/relationships');
  const dependency = getByRole('combobox', { name: schemaText.dependent() });
  const { relationships } = genericTables.CollectionObject;
  await user.selectOptions(dependency, 'dependent');
  expect(within(getByRole('rowgroup')).getAllByRole('row')).toHaveLength(
    relationships.filter((relationship) => relationship.isDependent()).length
  );
  await user.selectOptions(dependency, 'independent');
  expect(within(getByRole('rowgroup')).getAllByRole('row')).toHaveLength(
    relationships.filter((relationship) => !relationship.isDependent()).length
  );
});
