import type { queries } from '@testing-library/react';
import { within } from '@testing-library/react';
import React from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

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
