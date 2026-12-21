import { renderHook, waitFor } from '@testing-library/react';

import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import * as permissions from '../../Permissions/helpers';
import { useAdmins } from '../Institution';

requireContext();

afterEach(() => {
  jest.restoreAllMocks();
});

const legacyOnly = { userid: 3, username: 'carol' };
const listAdmins = jest.fn(() => ({
  sp7_admins: [
    { userid: 1, username: 'alice' },
    { userid: 2, username: 'bob' },
  ],
  sp6_admins: [{ userid: 2, username: 'bob' }, legacyOnly],
}));
overrideAjax('/permissions/list_admins/', listAdmins);

test('keeps institution and legacy admin memberships independent', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { result } = renderHook(useAdmins);

  await waitFor(() => expect(result.current).toBeDefined());
  expect(result.current?.admins).toEqual(new Set([1, 2]));
  expect(result.current?.legacyAdmins).toEqual(new Set([2, legacyOnly.userid]));
});

test('skips the admin request without permission to list admins', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(false);
  listAdmins.mockClear();
  const { result } = renderHook(useAdmins);

  await waitFor(() => expect(result.current).toBeDefined());
  expect(listAdmins).not.toHaveBeenCalled();
  expect(result.current?.admins).toEqual(new Set());
  expect(result.current?.legacyAdmins).toEqual(new Set());
});

test('handles empty admin lists', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  listAdmins.mockReturnValueOnce({ sp7_admins: [], sp6_admins: [] });
  const { result } = renderHook(useAdmins);

  await waitFor(() => expect(result.current).toBeDefined());
  expect(result.current?.admins).toEqual(new Set());
  expect(result.current?.legacyAdmins).toEqual(new Set());
});
