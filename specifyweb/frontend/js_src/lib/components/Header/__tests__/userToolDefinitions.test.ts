import { headerText } from '../../../localization/header';
import { commonText } from '../../../localization/common';

const mockHasPermission = jest.fn();
const mockUserInformation = {
  isadmin: false,
  isauthenticated: true,
};

jest.mock('../../Permissions/helpers', () => ({
  hasPermission: (resource: string, action: string) =>
    mockHasPermission(resource, action),
  hasTablePermission: () => true,
  hasToolPermission: () => true,
}));

jest.mock('../../Permissions', () => ({
  fetchContext: Promise.resolve(),
}));

jest.mock('../../InitialContext/userInformation', () => ({
  userInformation: mockUserInformation,
  fetchContext: Promise.resolve(),
}));

jest.mock('../../InitialContext/treeRanks', () => ({
  getDisciplineTrees: () => [],
}));

beforeEach(() => {
  mockHasPermission.mockClear();
  mockHasPermission.mockReturnValue(true);
  mockUserInformation.isadmin = false;
});

async function loadUserTools() {
  let promise:
    | ReturnType<typeof import('../userToolDefinitions').rawUserToolsPromise>
    | undefined;
  jest.isolateModules(() => {
    const { rawUserToolsPromise } =
      require('../userToolDefinitions') as typeof import('../userToolDefinitions');
    promise = rawUserToolsPromise();
  });
  return promise!;
}

// [Header] Hide backup without permission
test('hides backup without permission', async () => {
  mockHasPermission.mockImplementation(
    (resource: string, action: string) =>
      resource !== '/export/backup' || action !== 'execute'
  );

  const userTools = await loadUserTools();

  expect(
    userTools[headerText.administration()].downloadDatabase
  ).toBeUndefined();
});

// [Header] Show backup with permission
test('shows backup with permission', async () => {
  const userTools = await loadUserTools();

  expect(userTools[headerText.administration()].downloadDatabase).toBeDefined();
  expect(mockHasPermission).toHaveBeenCalledWith('/export/backup', 'execute');
});

// [Header] Hide system config from non-admin
test('hides system config from non-admin', async () => {
  const userTools = await loadUserTools();

  expect(
    userTools[headerText.administration()].systemConfigurationTool
  ).toBeUndefined();

  mockUserInformation.isadmin = true;
  const adminTools = await loadUserTools();
  expect(
    adminTools[headerText.administration()].systemConfigurationTool
  ).toBeDefined();
});

test('only shows RSS feed update to admins with permission', async () => {
  expect(
    (await loadUserTools())[commonText.export()].updateExportFeed
  ).toBeUndefined();

  mockUserInformation.isadmin = true;
  expect(
    (await loadUserTools())[commonText.export()].updateExportFeed
  ).toBeDefined();

  mockHasPermission.mockImplementation(
    (resource: string, action: string) =>
      resource !== '/export/feed' || action !== 'force_update'
  );
  expect(
    (await loadUserTools())[commonText.export()].updateExportFeed
  ).toBeUndefined();
});

test('only shows DwC archive creation to admins with permission', async () => {
  expect((await loadUserTools())[commonText.export()].makeDwca).toBeUndefined();
  mockUserInformation.isadmin = true;
  expect((await loadUserTools())[commonText.export()].makeDwca).toBeDefined();
  mockHasPermission.mockImplementation(
    (resource: string, action: string) =>
      resource !== '/export/dwca' || action !== 'execute'
  );
  expect((await loadUserTools())[commonText.export()].makeDwca).toBeUndefined();
});
