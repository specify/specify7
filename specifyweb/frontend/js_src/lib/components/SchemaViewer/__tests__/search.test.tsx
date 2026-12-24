import React from 'react';

import { schemaText } from '../../../localization/schema';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { genericTables } from '../../DataModel/tables';
import { SchemaViewerAside } from '../Aside';
import { createSchemaSearch } from '../search';

requireContext();

test('table names, localized captions and IDs rank exact matches first', () => {
  const search = createSchemaSearch(Object.values(genericTables));
  expect(search('AgEnt').tables[0].id).toBe('agent');
  expect(search('Collection   Object').tables[0].id).toBe('collectionobject');
  expect(search('1').tables[0].id).toBe('collectionobject');
  expect(search('#1').tables).toHaveLength(1);
});

test('finds member names, captions, database columns and related tables', () => {
  const search = createSchemaSearch([genericTables.CollectionObject]);
  expect(search('CollectionObject').fields).toHaveLength(0);
  expect(search('catalogNUMBER').fields[0].id).toBe(
    'collectionobject/fields/catalogNumber'
  );
  expect(search('phenology').fields[0].id).toBe(
    'collectionobject/fields/text1'
  );
  expect(search('catalogerID').relationships[0].id).toBe(
    'collectionobject/relationships/cataloger'
  );
  expect(search('agent').relationships.map(({ id }) => id)).toContain(
    'collectionobject/relationships/cataloger'
  );
});

test('common terms produce a bounded list and can be qualified by table', () => {
  const search = createSchemaSearch(Object.values(genericTables));
  const broad = search('remarks');
  expect(broad.truncated).toBe(true);
  expect(broad.fields.length).toBeLessThan(
    Object.values(genericTables).filter(
      (table) => table.getField('remarks') !== undefined
    ).length
  );
  const specific = search('  CollectionObject   remarks ');
  expect(specific.truncated).toBe(false);
  expect(specific.fields.map(({ id }) => id)).toContain(
    'collectionobject/fields/remarks'
  );
});

test('Enter opens the first result and keeps the query across jumps', async () => {
  const onNavigate = jest.fn();
  const sidebar = (current: string): JSX.Element => (
    <SchemaViewerAside current={current} onNavigate={onNavigate} />
  );
  const { getByRole, user, rerender } = mount(sidebar('tables'));
  const search = getByRole('searchbox', { name: schemaText.searchSchema() });
  const id = 'collectionobject/fields/catalogNumber';
  await user.click(search);
  await user.paste('collectionobject catalogNumber');
  expect(onNavigate).not.toHaveBeenCalled();
  await user.keyboard('{Enter}');
  expect(onNavigate).toHaveBeenCalledWith(id);
  rerender(sidebar(id));
  expect(search).toHaveValue('collectionobject catalogNumber');
  const selected = getByRole('link', { name: /^catalogNumber /u });
  expect(selected).toHaveAttribute('href', `#${id}`);
  expect(selected).toHaveAttribute('aria-current', 'location');
});

test('the narrow layout lets users jump to results and clear search', async () => {
  const onNavigate = jest.fn();
  const { user, getByRole } = mount(
    <SchemaViewerAside
      current="CollectionObject/fields"
      onNavigate={onNavigate}
    />
  );
  const search = getByRole('searchbox');
  await user.click(search);
  await user.paste('collectionobject catalogNumber');
  const alternate = 'collectionobject/fields/altCatalogNumber';
  await user.selectOptions(getByRole('combobox'), alternate);
  expect(onNavigate).toHaveBeenLastCalledWith(alternate);
  await user.click(search);
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(getByRole('link', { name: /^CollectionObject /u })).toHaveAttribute(
    'aria-current',
    'location'
  );
});
