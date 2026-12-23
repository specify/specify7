import { screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Contexts } from '../../Core/Contexts';
import * as permissions from '../../Permissions/helpers';
import { SecurityCollectionRole } from '../CollectionRole';
import { CreateCollectionRole } from '../CreateRole';

requireContext();

jest.mock('../../Forms/OtherCollectionView', () => {
  const collections = [{ id: 1, collectionName: 'Fish' }];
  return { useAvailableCollections: (): typeof collections => collections };
});

const role = {
  name: 'Cataloger',
  description: 'View agents',
  policies: { '/table/agent': ['read'] },
};
const copy = { ...role, name: 'Cataloger (2)' };
const createRole = jest.fn(() => ({ ...copy, id: 8 }));

overrideAjax('/permissions/roles/1/', [{ ...role, id: 7 }]);
overrideAjax('/permissions/roles/1/', createRole, {
  method: 'POST',
  body: copy,
});

afterEach(() => {
  jest.restoreAllMocks();
});

// [Security] Create a role from an existing collection role
test('creates a role from an existing role', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const context = {
    collection: { id: 1, collectionName: 'Fish' },
    getSetLibraryRoles: [{}],
    getSetRoles: [{}, jest.fn()],
    getSetUserRoles: [[]],
  };
  const { user } = mount(
    <MemoryRouter>
      <Contexts>
        <Routes>
          <Route element={<Outlet context={context} />}>
            <Route element={<CreateCollectionRole />} index />
            <Route
              element={<SecurityCollectionRole />}
              path="/specify/security/collection/1/role/new/"
            />
            <Route element={null} path="/specify/security/collection/1/" />
          </Route>
        </Routes>
      </Contexts>
    </MemoryRouter>
  );

  await user.click(await screen.findByRole('button', { name: role.name }));
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(copy.name);
  expect(screen.getByRole('textbox', { name: /^description/iu })).toHaveValue(
    role.description
  );
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  expect(createRole).toHaveBeenCalledTimes(1);
});
