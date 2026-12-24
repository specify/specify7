import type { queries } from '@testing-library/react';
import { waitFor, within } from '@testing-library/react';
import React from 'react';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { preferencesText } from '../../../localization/preferences';
import { statsText } from '../../../localization/stats';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import type { RA } from '../../../utils/types';
import { localized } from '../../../utils/types';
import * as permissions from '../../Permissions/helpers';
import { BasePreferences } from '../../Preferences/BasePreferences';
import { collectionPreferenceDefinitions } from '../../Preferences/CollectionDefinitions';
import { collectionPreferences } from '../../Preferences/collectionPreferences';
import type { WelcomePageMode } from '../../Preferences/Renderers';
import { WelcomePageModePreferenceItem } from '../../Preferences/Renderers';
import { userPreferenceDefinitions } from '../../Preferences/UserDefinitions';
import { userPreferences } from '../../Preferences/userPreferences';
import { QueryBuilder } from '../../QueryBuilder/Wrapped';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import {
  findDefaultStat,
  mockStatsRequests,
} from '../../Statistics/__tests__/statsPageTestUtils';
import { defaultLayoutGenerated } from '../../Statistics/StatsSpec';
import { HomePage, WelcomeView } from '../index';

jest.mock('../../QueryBuilder/Wrapped', () => ({
  QueryBuilder: jest.fn(() => null),
}));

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
  readonly collection: BasePreferences<typeof collectionPreferenceDefinitions>;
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
  return { ...view, collection, preferences };
}

test('choosing Statistics shows the dashboard below Express Search on Home', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, getAllByRole, user, preferences } = mountHome();
  const picker = getByRole('combobox');
  expect(picker).toHaveDisplayValue(preferencesText.defaultImage());
  const search = getByRole('searchbox', { name: commonText.search() });
  expect(getByRole('search')).not.toHaveClass(
    '[&_input[type=search]]:bg-white'
  );
  expect(getByRole('search')).toHaveClass('mx-auto');
  await user.type(search, 'Taxon');
  await user.selectOptions(picker, statsText.statistics());
  expect(preferences.get('welcomePage', 'general', 'mode')).toBe('statistics');
  const preview = getByRole('region', { name: statsText.statistics() });
  await within(preview).findByText('826 / 430');
  expect(getByRole('search')).toHaveClass('[&_input[type=search]]:bg-white');
  const statsSearch = within(preview).getByRole('combobox', {
    name: commonText.searchFor({ resource: statsText.statistics() }),
  });
  await user.type(statsSearch, 'EtOH{Enter}');
  expect(document.activeElement).toHaveTextContent('EtOH');
  expect(search).toHaveValue('Taxon');
  expect(getAllByRole('searchbox')).toEqual([search]);
  expect(getByRole('search')).toHaveClass('mx-auto');
  expect(search.compareDocumentPosition(preview)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING
  );
  await user.type(search, '{Enter}');
  expect(getByRole('status')).toHaveTextContent(
    'PUSH /specify/express-search/?q=Taxon'
  );
});

test('Home submits Express Search independently of the configuration button', async () => {
  jest.spyOn(permissions, 'hasToolPermission').mockReturnValue(true);
  const { getByRole, user } = mountHome();
  const search = within(getByRole('search'));
  expect(
    search.getByRole('button', { name: commonText.configureExpressSearch() })
  ).toHaveAttribute('type', 'button');
  await user.type(search.getByRole('searchbox'), 'Taxon');
  await user.click(search.getByRole('button', { name: commonText.search() }));
  expect(getByRole('status')).toHaveTextContent(
    'PUSH /specify/express-search/?q=Taxon'
  );
});

test('Home previews shared and private counts without editing or saving layouts', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, user, collection, preferences } = mountHome('statistics');
  const preview = within(getByRole('region', { name: statsText.statistics() }));
  const [shared, personal] = defaultLayoutGenerated;
  const sharedPage = await preview.findByRole('button', { name: shared.label });
  const personalPage = preview.getByRole('button', { name: personal.label });
  expect(sharedPage).toHaveAttribute('aria-current', 'page');
  const refresh = preview.getByRole('button', { name: statsText.refresh() });
  expect(refresh).toHaveTextContent(statsText.refresh());
  expect(refresh).toHaveClass('bg-[color:var(--secondary-button-color)]');
  expect(refresh.compareDocumentPosition(preview.getByRole('combobox'))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING
  );
  const expectReadOnly = (): void => {
    expect(preview.queryByText(statsText.statistics())).not.toBeInTheDocument();
    expect(
      preview.queryByRole('button', { name: commonText.edit() })
    ).not.toBeInTheDocument();
    expect(
      preview.queryByRole('button', { name: statsText.downloadAsTSV() })
    ).not.toBeInTheDocument();
  };
  expectReadOnly();
  await waitFor(() => expect(refresh).toBeEnabled());
  await user.click(refresh);
  await preview.findByText('826 / 430');
  await user.click(personalPage);
  expect(personalPage).toHaveAttribute('aria-current', 'page');
  await preview.findByText(personal.categories[0].items[0].label);
  expectReadOnly();
  await waitFor(() => expect(refresh).toBeEnabled());
  expect(collection.get('statistics', 'appearance', 'layout')).toBeUndefined();
  expect(preferences.get('statistics', 'appearance', 'layout')).toBeUndefined();
});

test('clicking a Home count runs its query without offering to save or clone it', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, queryByRole, user, collection, preferences } =
    mountHome('statistics');
  const preview = within(getByRole('region', { name: statsText.statistics() }));
  await user.click(await preview.findByText('826 / 430'));
  const results = within(getByRole('dialog', { name: 'C&S' }));
  expect(jest.mocked(QueryBuilder).mock.lastCall?.[0]).toMatchObject({
    autoRun: true,
    isEmbedded: true,
    onChange: undefined,
  });
  expect(
    results.queryByRole('button', { name: commonText.save() })
  ).not.toBeInTheDocument();
  expect(
    results.queryByRole('button', { name: formsText.clone() })
  ).not.toBeInTheDocument();
  await user.click(results.getByRole('button', { name: commonText.close() }));
  await user.click(await preview.findByText('42%'));
  expect(queryByRole('dialog')).not.toBeInTheDocument();
  expect(collection.get('statistics', 'appearance', 'layout')).toBeUndefined();
  expect(preferences.get('statistics', 'appearance', 'layout')).toBeUndefined();
});

test('Home shows a long category in one scrollable list in saved order', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
  const { getByRole, user, collection } = mountHome();
  const regions: RA<string> = ['West', 'East', 'South', 'North', 'Central'];
  const items = regions.map((name, index) => ({
    ...findDefaultStat('holdings', 'specimens'),
    label: localized(name),
    itemValue: index + 1,
  }));
  const layout = [
    {
      label: 'Specimens',
      categories: [{ label: 'Regions', items }],
      lastUpdated: undefined,
    },
  ];
  collection.set('statistics', 'appearance', 'layout', layout);
  await user.selectOptions(getByRole('combobox'), statsText.statistics());
  const preview = within(getByRole('region', { name: statsText.statistics() }));
  await preview.findByRole('button', { name: 'Specimens', current: 'page' });
  const list = preview.getByRole('list', { name: 'Regions' });
  expect(list).toHaveClass('overflow-y-auto');
  const rows = within(list).getAllByText((text) => regions.includes(text));
  expect(rows.map(({ textContent }) => textContent)).toEqual(regions);
  rows.forEach((row) => expect(row).toBeVisible());
  expect(collection.get('statistics', 'appearance', 'layout')).toEqual(layout);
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
  expect(dashboard.getByRole('combobox')).toBeEnabled();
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
