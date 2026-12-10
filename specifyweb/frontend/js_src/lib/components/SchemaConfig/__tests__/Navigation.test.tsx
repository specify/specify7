import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';

import { requireContext } from '../../../tests/helpers';
import { localized } from '../../../utils/types';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { ChooseSchemaLanguage } from '../Languages';
import type { SchemaData } from '../schemaData';
import { SchemaConfigSidebar } from '../Sidebar';

// Only modifiedTables is read here; the unsaved marker is out of scope.
jest.mock('../Store', () => ({
  useSchemaConfig: () => ({ modifiedTables: [] }),
}));

requireContext();

const schemaData: Pick<SchemaData, 'languages'> = {
  languages: {
    'en-us': localized('English'),
    'fr-fr': localized('Français'),
    'zh-hans': localized('Chinese (Simplified)'),
  },
};

// [SchemaConfig] List the schema languages
test('lists the schema languages', () => {
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <MemoryRouter initialEntries={['/specify/schema-config/']}>
        <Routes>
          <Route element={<Outlet context={schemaData} />}>
            <Route
              element={<ChooseSchemaLanguage />}
              path="/specify/schema-config/"
            />
          </Route>
        </Routes>
      </MemoryRouter>
    </UnloadProtectsContext.Provider>
  );

  expect(screen.getByRole('link', { name: 'English (us)' })).toHaveAttribute(
    'href',
    '/specify/schema-config/en-us/'
  );
  expect(screen.getByRole('link', { name: 'Français (fr)' })).toHaveAttribute(
    'href',
    '/specify/schema-config/fr-fr/'
  );
  expect(
    screen.getByRole('link', { name: 'Chinese (Simplified)' })
  ).toHaveAttribute('href', '/specify/schema-config/zh-hans/');
  expect(within(screen.getByRole('list')).getAllByRole('link')).toHaveLength(3);
});

// [SchemaConfig] Link to the selected base table
test('links to the selected base table', () => {
  render(
    <MemoryRouter
      initialEntries={['/specify/schema-config/en-us/CollectionObject/']}
    >
      <Routes>
        <Route
          element={<SchemaConfigSidebar tableName="CollectionObject" />}
          path="/specify/schema-config/:language/:tableName"
        />
      </Routes>
    </MemoryRouter>
  );

  expect(screen.getByRole('link', { name: 'Agent' })).toHaveAttribute(
    'href',
    '/specify/schema-config/en-us/Agent/'
  );
  expect(document.querySelector('a[aria-current="page"]')).toHaveAttribute(
    'href',
    '/specify/schema-config/en-us/CollectionObject/'
  );
});
