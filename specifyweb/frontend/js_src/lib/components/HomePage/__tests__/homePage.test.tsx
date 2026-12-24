import type { queries } from '@testing-library/react';
import { within } from '@testing-library/react';
import React from 'react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { preferencesText } from '../../../localization/preferences';
import { statsText } from '../../../localization/stats';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import * as permissions from '../../Permissions/helpers';
import { BasePreferences } from '../../Preferences/BasePreferences';
import { collectionPreferenceDefinitions } from '../../Preferences/CollectionDefinitions';
import { collectionPreferences } from '../../Preferences/collectionPreferences';
import type { WelcomePageMode } from '../../Preferences/Renderers';
import { WelcomePageModePreferenceItem } from '../../Preferences/Renderers';
import { userPreferenceDefinitions } from '../../Preferences/UserDefinitions';
import { userPreferences } from '../../Preferences/userPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { mockStatsRequests } from '../../Statistics/__tests__/statsPageTestUtils';
import { HomePage, WelcomeView } from '../index';

requireContext();
mockStatsRequests();

afterEach(() => {
  jest.restoreAllMocks();
});

function ModePicker(): JSX.Element {
  const [mode, setMode] = userPreferences.use('welcomePage', 'general', 'mode');
  return (
    <WelcomePageModePreferenceItem
      category="welcomePage"
      definition={
        userPreferenceDefinitions.welcomePage.subCategories.general.items.mode
      }
      item="mode"
      subcategory="general"
      value={mode}
      onChange={setMode}
    />
  );
}

function Location(): JSX.Element {
  const { pathname, search } = useLocation();
  return <output>{`${useNavigationType()} ${pathname}${search}`}</output>;
}

type HomeView = ReturnType<typeof mount<typeof queries>> & {
  readonly preferences: BasePreferences<typeof userPreferenceDefinitions>;
};

function mountHome(
  mode: WelcomePageMode = 'default',
  path = '/specify/',
  showSearch = true
): HomeView {
  const collection = new BasePreferences({
    definitions: collectionPreferenceDefinitions,
    values: { fetchUrl: '', resourceName: 'CollectionPreferences' },
    defaultValues: undefined,
    developmentGlobal: '_testCollectionPreferences',
    syncChanges: false,
  });
  const preferences = new BasePreferences({
    definitions: userPreferenceDefinitions,
    values: { fetchUrl: '', resourceName: 'UserPreferences' },
    defaultValues: undefined,
    developmentGlobal: '_testUserPreferences',
    syncChanges: false,
  });
  preferences.set('welcomePage', 'general', 'mode', mode);
  preferences.set('welcomePage', 'general', 'addSearchBar', showSearch);
  const view = mount(
    <userPreferences.Context.Provider value={preferences}>
      <ModePicker />
      <collectionPreferences.Context.Provider value={collection}>
        <UnloadProtectsContext.Provider value={[]}>
          <MemoryRouter initialEntries={[path]}>
            <Location />
            <Routes>
              <Route element={<HomePage />} path="/specify/" />
              <Route
                element={<WelcomeView />}
                path="/specify/express-search/"
              />
            </Routes>
          </MemoryRouter>
        </UnloadProtectsContext.Provider>
      </collectionPreferences.Context.Provider>
    </userPreferences.Context.Provider>
  );
  return { ...view, preferences };
}

test('choosing Statistics shows the dashboard below Express Search on Home', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, getAllByRole, user, preferences } = mountHome();
  const picker = getByRole('combobox');
  expect(picker).toHaveDisplayValue(preferencesText.defaultImage());
  const search = getByRole('searchbox', { name: commonText.search() });
  await user.selectOptions(picker, statsText.statistics());
  expect(preferences.get('welcomePage', 'general', 'mode')).toBe('statistics');
  const dashboard = within(
    getByRole('region', { name: statsText.statistics() })
  );
  const filter = await dashboard.findByRole('searchbox');
  expect(getAllByRole('searchbox')).toEqual([search, filter]);
  expect(getByRole('status')).toHaveTextContent(/^POP \/specify\/$/u);
  await user.type(search, 'Taxon{Enter}');
  expect(getByRole('status')).toHaveTextContent(
    'PUSH /specify/express-search/?q=Taxon'
  );
});

test('a saved Statistics home works with Express Search turned off', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, queryByRole } = mountHome(
    'statistics',
    '/specify/',
    false
  );
  const dashboard = within(
    getByRole('region', { name: statsText.statistics() })
  );
  await expect(dashboard.findByText('826 / 430')).resolves.toBeInTheDocument();
  expect(
    queryByRole('searchbox', { name: commonText.search() })
  ).not.toBeInTheDocument();
  expect(getByRole('status')).toHaveTextContent(/^POP \/specify\/$/u);
});

test('a saved Statistics home falls back to Welcome without query execution access', () => {
  const allowed = jest
    .spyOn(permissions, 'hasPermission')
    .mockReturnValue(false);
  const { getByRole } = mountHome('statistics');
  expect(allowed).toHaveBeenCalledWith('/querybuilder/query', 'execute');
  expect(getByRole('searchbox')).toBeInTheDocument();
  expect(getByRole('status')).toHaveTextContent(/^POP \/specify\/$/u);
  expect(getByRole('combobox')).toHaveDisplayValue(statsText.statistics());
});

test('Statistics is not offered without query execution access', () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(false);
  const { queryByRole } = mountHome();
  expect(
    queryByRole('option', { name: statsText.statistics() })
  ).not.toBeInTheDocument();
});

test('Express Search keeps its welcome image when Statistics is the home page', () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole } = mountHome('statistics', '/specify/express-search/');
  expect(getByRole('status')).toHaveTextContent('POP /specify/express-search/');
  expect(getByRole('img')).toHaveAttribute(
    'src',
    expect.stringContaining('splash_screen')
  );
});
