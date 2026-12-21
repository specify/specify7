import { localized } from '../../../utils/types';
import { mergeCollectionUsers } from '../CollectionHooks';

test('does not expose a list when collection roles are unavailable', () => {
  const user = { userId: 1, userName: localized('Admin') };
  expect(mergeCollectionUsers(undefined, [user], new Set([1]))).toBeUndefined();
});

test('combines overlapping policy and admin access into one row per user', () => {
  const admin = { userId: 1, userName: localized('Alice') };
  const member = { userId: 2, userName: localized('Bob') };
  const roles = [
    { ...member, presence: 'inactive', roles: [] },
    { ...admin, presence: 'active', roles: [] },
  ] as const;

  expect(mergeCollectionUsers(roles, [admin], new Set([1]))).toEqual([
    roles[1],
  ]);
  expect(mergeCollectionUsers(roles, [], new Set([1, 2]))).toEqual([
    roles[1],
    roles[0],
  ]);
  expect(mergeCollectionUsers(roles, [])).toEqual([]);
});

test('preserves presence for policy-only users when merging collection users', () => {
  const userRoles = [
    {
      userId: 1,
      userName: localized('User with role'),
      presence: 'active',
      roles: [],
    },
    {
      userId: 2,
      userName: localized('User without policy'),
      presence: 'offline',
      roles: [{ roleId: 1, roleName: localized('Role') }],
    },
  ] as const;

  const usersWithPolicies = [
    { userId: 1, userName: localized('User with role') },
  ] as const;

  expect(mergeCollectionUsers(userRoles, usersWithPolicies)).toEqual([
    {
      userId: 1,
      userName: localized('User with role'),
      presence: 'active',
      roles: [],
    },
    {
      userId: 2,
      userName: localized('User without policy'),
      presence: 'offline',
      roles: [{ roleId: 1, roleName: localized('Role') }],
    },
  ]);
});
