import type { queries } from '@testing-library/react';
import React from 'react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

import { preferencesText } from '../../../localization/preferences';
import { statsText } from '../../../localization/stats';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import * as permissions from '../../Permissions/helpers';
import { BasePreferences } from '../../Preferences/BasePreferences';
import type { WelcomePageMode } from '../../Preferences/Renderers';
import { WelcomePageModePreferenceItem } from '../../Preferences/Renderers';
import { userPreferenceDefinitions } from '../../Preferences/UserDefinitions';
import { userPreferences } from '../../Preferences/userPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { HomePage, WelcomeView } from '../index';

requireContext();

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
  const { pathname } = useLocation();
  const action = useNavigationType();
  return (
    <output>
      {action} {pathname}
    </output>
  );
}

type HomeView = ReturnType<typeof mount<typeof queries>> & {
  readonly preferences: BasePreferences<typeof userPreferenceDefinitions>;
};

function mountHome(
  mode: WelcomePageMode = 'default',
  path = '/specify/'
): HomeView {
  const preferences = new BasePreferences({
    definitions: userPreferenceDefinitions,
    values: { fetchUrl: '', resourceName: 'UserPreferences' },
    defaultValues: undefined,
    developmentGlobal: '_testUserPreferences',
    syncChanges: false,
  });
  preferences.set('welcomePage', 'general', 'mode', mode);
  const view = mount(
    <userPreferences.Context.Provider value={preferences}>
      <ModePicker />
      <UnloadProtectsContext.Provider value={[]}>
        <MemoryRouter initialEntries={[path]}>
          <Location />
          <Routes>
            <Route element={<HomePage />} path="/specify/" />
            <Route
              element={<WelcomeView hideSearchBar />}
              path="/specify/express-search/"
            />
            <Route
              element={<h1>{statsText.statistics()}</h1>}
              path="/specify/stats/"
            />
          </Routes>
        </MemoryRouter>
      </UnloadProtectsContext.Provider>
    </userPreferences.Context.Provider>
  );
  return { ...view, preferences };
}

test('choosing Statistics replaces the home URL with the Statistics page', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, user, preferences } = mountHome();
  const picker = getByRole('combobox');
  expect(picker).toHaveDisplayValue(preferencesText.defaultImage());
  expect(getByRole('searchbox')).toBeInTheDocument();
  await user.selectOptions(picker, statsText.statistics());
  expect(preferences.get('welcomePage', 'general', 'mode')).toBe('statistics');
  expect(getByRole('status')).toHaveTextContent('REPLACE /specify/stats/');
});

test('a saved Statistics preference takes effect on the next visit', () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole } = mountHome('statistics');
  expect(getByRole('heading')).toHaveTextContent(statsText.statistics());
  expect(getByRole('status')).toHaveTextContent('REPLACE /specify/stats/');
});

test('a saved Statistics home falls back to Welcome without query execution access', () => {
  const allowed = jest
    .spyOn(permissions, 'hasPermission')
    .mockReturnValue(false);
  const { getByRole } = mountHome('statistics');
  expect(allowed).toHaveBeenCalledWith('/querybuilder/query', 'execute');
  expect(getByRole('searchbox')).toBeInTheDocument();
  expect(getByRole('status')).toHaveTextContent('POP /specify/');
  expect(getByRole('combobox')).toHaveDisplayValue(statsText.statistics());
});

test('Statistics is not offered without query execution access', () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(false);
  const { queryByRole } = mountHome();
  expect(
    queryByRole('option', { name: statsText.statistics() })
  ).not.toBeInTheDocument();
});

test('the Welcome view in Express Search does not redirect to Statistics', () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole } = mountHome('statistics', '/specify/express-search/');
  expect(getByRole('status')).toHaveTextContent('POP /specify/express-search/');
  expect(getByRole('img')).toHaveAttribute(
    'src',
    expect.stringContaining('splash_screen')
  );
});
