import { act, render, screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { userText } from '../../../localization/user';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { MINUTE } from '../../Atoms/timeUnits';
import { userInformation } from '../../InitialContext/userInformation';
import * as permissions from '../../Permissions/helpers';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { CollectionView } from '../Collection';

requireContext();

overrideAjax('/permissions/list_admins/', {
  sp7_admins: [
    { userid: 1, username: 'Alice' },
    { userid: 3, username: 'Carol' },
  ],
  sp6_admins: [{ userid: 4, username: 'Dave' }],
});
const getUserRoles = jest.fn(() => [
  {
    userid: 3,
    username: 'Carol',
    presence: 'inactive',
    roles: [{ roleid: 5, rolename: 'Cataloger' }],
  },
  { userid: 4, username: 'Dave', presence: null, roles: [] },
  { userid: 1, username: 'Alice', presence: 'active', roles: [] },
  {
    userid: 2,
    username: 'Bob',
    presence: 'offline',
    roles: [{ roleid: 6, rolename: 'Viewer' }],
  },
]);
overrideAjax('/permissions/user_roles/4/', getUserRoles);

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function renderCollection(canListAdmins: boolean, canReadRoles = true): void {
  jest
    .spyOn(permissions, 'hasPermission')
    .mockImplementation(
      (resource) =>
        (resource === '/permissions/user/roles' && canReadRoles) ||
        (resource === '/permissions/list_admins' && canListAdmins)
    );
  jest
    .spyOn(permissions, 'hasTablePermission')
    .mockImplementation((table) => table === 'SpecifyUser');
  render(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <CollectionView collection={userInformation.availableCollections[0]} />
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );
}

test('lists institution admins once with their roles and presence', async () => {
  renderCollection(true);
  const admin = await screen.findByRole('link', { name: /Alice/u });
  expect(admin).toHaveAttribute('href', '/specify/security/user/1/');
  expect(within(admin).getByRole('img')).toHaveAccessibleName(
    userText.presenceActive()
  );
  const rows = screen.getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual([
    'Alice (Institution Admin)',
    'Bob (Viewer)',
    'Carol (Institution Admin and Cataloger)',
  ]);
});

test('without admin list permission only collection assignments appear', async () => {
  renderCollection(false);
  const rows = await screen.findAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual([
    'Bob (Viewer)',
    'Carol (Cataloger)',
  ]);
});

test('refreshes presence for an admin without collection assignments', async () => {
  jest.useFakeTimers();
  renderCollection(true);
  const admin = await screen.findByRole('link', { name: /Alice/u });
  getUserRoles.mockReturnValueOnce([
    { userid: 1, username: 'Alice', presence: 'inactive', roles: [] },
  ]);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(MINUTE / 2);
  });
  expect(admin).toHaveTextContent('Alice (Institution Admin)');
  expect(within(admin).getByRole('img')).toHaveAccessibleName(
    userText.presenceInactive()
  );
});

test('admin list access alone does not expose the collection user list', async () => {
  renderCollection(true, false);
  // Let the admin request resolve before checking the current-user fallback.
  await act(async () => {
    await Promise.resolve();
  });
  const currentUser = screen.getByRole('link', {
    name: userInformation.name,
  });
  expect(currentUser).toHaveAttribute(
    'href',
    `/specify/security/user/${userInformation.id}/`
  );
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
});
