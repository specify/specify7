import { screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { commonText } from '../../../localization/common';
import { statsText } from '../../../localization/stats';
import { overrideAjax } from '../../../tests/ajax';
import { mount } from '../../../tests/reactUtils';
import { f } from '../../../utils/functools';
import type { IR, RA } from '../../../utils/types';
import { SetMenuContext } from '../../Header/MenuContext';
import { BasePreferences } from '../../Preferences/BasePreferences';
import { collectionPreferenceDefinitions } from '../../Preferences/CollectionDefinitions';
import { collectionPreferences } from '../../Preferences/collectionPreferences';
import { userPreferenceDefinitions } from '../../Preferences/UserDefinitions';
import { userPreferences } from '../../Preferences/userPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { getNoAccessTables } from '../../QueryBuilder/helpers';
import {
  getBackendUrlToFetch,
  getDynamicQuerySpecsToFetch,
  makeSerializedFieldsFromPaths,
  resolveStatsSpec,
} from '../hooks';
import { StatsPage } from '../index';
import { defaultLayoutGenerated } from '../StatsSpec';
import type { CustomStat, DefaultStat, StatLayout } from '../types';

const backendResponses: IR<IR<unknown>> = {
  '/stats/collection/preparations/': {
    'C&S': { lots: 826, total: 430 },
    EtOH: { lots: 176, total: 985 },
  },
  '/stats/collection/locality_geography/percentGeoReferenced/': {
    percentGeoReferenced: 42,
  },
  '/stats/collection/attachments/percentCoImaged/': {
    percentCoImaged: 17,
  },
};

export function mockStatsRequests(): void {
  const backendUrls = Array.from(
    new Set([
      ...getBackendUrlToFetch(defaultLayoutGenerated),
      ...defaultLayoutGenerated
        .flatMap(({ categories }) => categories.flatMap(({ items }) => items))
        .map((item) =>
          item.type === 'DefaultStat' && item.itemType === 'BackEndStat'
            ? resolveStatsSpec(item, { showPreparationsTotal: true })
            : undefined
        )
        .map((spec) =>
          spec?.type === 'BackEndStat' ? spec.fetchUrl : undefined
        )
        .filter((url): url is string => url !== undefined),
    ])
  );

  backendUrls.forEach((url) => overrideAjax(url, backendResponses[url] ?? {}));

  overrideAjax(
    '/stored_query/ephemeral/',
    {
      count: 7,
      results: [
        [1, 'Holotype'],
        [2, 'Neotype'],
      ],
    },
    { method: 'POST' }
  );
}

export const mockSavedQueries = (objects: RA<IR<unknown>> = []): void => {
  overrideAjax(
    '/api/specify/spquery/?limit=10&specifyuser=2&offset=0&orderby=-name&query_archive=false&query_sharing=owned',
    { objects, meta: { limit: 10, offset: 0, total_count: objects.length } }
  );
  overrideAjax('/stored_query/shared-owned/', { queryIds: [] });
  overrideAjax('/stored_query/favorites/', { queryIds: [] });
  overrideAjax('/stored_query/folders/', { folders: [] });
};

const makeEmptyPreferences = <DEFINITIONS extends object>(
  definitions: DEFINITIONS
) =>
  new BasePreferences({
    definitions: definitions as never,
    values: { resourceName: 'Test', fetchUrl: '/context/test/' },
    defaultValues: undefined,
    developmentGlobal: '_testPreferences',
    syncChanges: false,
  });

const getLayout = (
  preferences: ReturnType<typeof makeEmptyPreferences>
): RA<StatLayout> | undefined =>
  preferences.get(
    'statistics' as never,
    'appearance' as never,
    'layout' as never
  );

const isQueryStat = (item: CustomStat | DefaultStat): boolean =>
  item.type === 'CustomStat' || item.itemType === 'QueryStat';

const canRead = (item: CustomStat | DefaultStat): boolean => {
  const querySpec = resolveStatsSpec(item, {
    showPreparationsTotal: true,
  })?.querySpec;
  return (
    querySpec === undefined ||
    getNoAccessTables(
      makeSerializedFieldsFromPaths(querySpec.tableName, querySpec.fields)
    ).length === 0
  );
};

export async function waitForInitialLoad(
  getSharedLayout: () => RA<StatLayout> | undefined
): Promise<RA<StatLayout>> {
  await waitFor(() => {
    const layout = getSharedLayout();
    expect(layout).toBeDefined();
    expect(layout![0].lastUpdated).toBeDefined();
    expect(getBackendUrlToFetch(layout!)).toEqual([]);
    expect(getDynamicQuerySpecsToFetch(layout!)).toEqual([]);
    layout![0].categories
      .flatMap(({ items }) => items)
      .filter((item) => isQueryStat(item) && canRead(item))
      .forEach((item) => expect(item.itemValue).toBeDefined());
  });
  return getSharedLayout()!;
}
export async function renderEmptyStatsPage() {
  const collection = makeEmptyPreferences(collectionPreferenceDefinitions);
  const user = makeEmptyPreferences(userPreferenceDefinitions);

  const page = (
    <SetMenuContext.Provider value={f.void}>
      <UnloadProtectsContext.Provider value={[]}>
        <collectionPreferences.Context.Provider value={collection as never}>
          <userPreferences.Context.Provider value={user as never}>
            <StatsPage />
          </userPreferences.Context.Provider>
        </collectionPreferences.Context.Provider>
      </UnloadProtectsContext.Provider>
    </SetMenuContext.Provider>
  );
  const result = mount(page);
  const getSharedLayout = () => getLayout(collection);
  return {
    ...result,
    remount: (): void => {
      result.rerender(<div />);
      result.rerender(page);
    },
    sharedLayout: await waitForInitialLoad(getSharedLayout),
    getSharedLayout,
    getPersonalLayout: () => getLayout(user),
  };
}

export type User = Awaited<ReturnType<typeof renderEmptyStatsPage>>['user'];

const getSection = (sectionName: string): HTMLElement =>
  screen.getByRole('heading', { name: sectionName }).closest('li')!;

const getPageItems = (sectionName: string): RA<HTMLElement> =>
  within(getSection(sectionName)).getAllByRole('listitem');

export const getPageButtons = (sectionName: string): RA<HTMLElement> =>
  getPageItems(sectionName).map(
    (item) => within(item).getAllByRole('button')[0]
  );

export const getPageNames = (sectionName: string) =>
  getPageButtons(sectionName).map(({ textContent }) => textContent);

export const getCurrentPageName = (sectionName: string = statsText.shared()) =>
  getPageButtons(sectionName).find(
    (page) => page.getAttribute('aria-current') === 'page'
  )?.textContent;

const findEditButton = (): HTMLElement | undefined =>
  screen
    .getAllByRole('button', { name: commonText.edit() })
    .find(({ textContent }) => textContent === commonText.edit());

export async function enterEditMode(user: User): Promise<void> {
  const editButton = findEditButton();
  if (editButton !== undefined) await user.click(editButton);
}

export async function openAddPageDialog(
  user: User,
  sectionName: string = statsText.shared()
): Promise<HTMLElement> {
  await enterEditMode(user);
  await user.click(
    within(getSection(sectionName)).getByRole('button', {
      name: commonText.add(),
    })
  );
  return screen.getByRole('dialog', { name: statsText.addPage() });
}

export async function addPage(
  user: User,
  name: string,
  sectionName: string
): Promise<void> {
  const dialog = await openAddPageDialog(user, sectionName);
  await user.type(within(dialog).getByRole('textbox'), name);
  await user.click(
    within(dialog).getByRole('button', { name: commonText.add() })
  );
}

export const addSharedPage = async (user: User, name: string): Promise<void> =>
  addPage(user, name, statsText.shared());

export async function openEditPageDialog(
  user: User,
  pageName: string,
  sectionName: string = statsText.shared()
): Promise<HTMLElement> {
  await enterEditMode(user);
  const pageItem = getPageItems(sectionName).find(
    (item) => within(item).getAllByRole('button')[0].textContent === pageName
  )!;
  await user.click(
    within(pageItem).getByRole('button', { name: commonText.edit() })
  );
  return screen.getByRole('dialog', { name: statsText.editPage() });
}

export async function deletePage(
  user: User,
  pageName: string,
  sectionName: string = statsText.shared()
): Promise<void> {
  const dialog = await openEditPageDialog(user, pageName, sectionName);
  await user.click(
    within(dialog).getByRole('button', { name: commonText.remove() })
  );
}

export const getCategoryInputs = (): RA<HTMLInputElement> =>
  screen
    .getAllByRole<HTMLInputElement>('textbox')
    .filter((input) => input.closest('ul') === null);

export async function addPageWithCategory(user: User): Promise<void> {
  await addSharedPage(user, 'Stats Page');
  await user.click(
    screen.getByRole('button', { name: statsText.addACategory() })
  );
  await user.type(getCategoryInputs()[0], 'My Stats');
}

export async function openChooseStatisticsDialog(
  user: User
): Promise<HTMLElement> {
  await user.click(
    within(getCategoryInputs()[0].closest('li')!).getByRole('button', {
      name: commonText.add(),
    })
  );
  return screen.findByRole('dialog', { name: statsText.chooseStatistics() });
}

export const getCategoryItems = (
  getSharedLayout: () => RA<StatLayout> | undefined
) => getSharedLayout()!.at(-1)!.categories[0].items;

export const getStatInputs = (categoryIndex: number): RA<HTMLInputElement> =>
  within(getCategoryInputs()[categoryIndex].closest('li')!)
    .getAllByRole<HTMLInputElement>('textbox')
    .filter((input) => input.closest('ul') !== null);

export async function saveAndReopenEditing(user: User): Promise<void> {
  const collectionSync = jest.spyOn(collectionPreferences, 'awaitSynced');
  const userSync = jest.spyOn(userPreferences, 'awaitSynced');
  await user.click(screen.getByRole('button', { name: commonText.save() }));

  expect(
    screen.queryByRole('button', { name: commonText.cancel() })
  ).not.toBeInTheDocument();
  expect(collectionSync).toHaveBeenCalled();
  expect(userSync).toHaveBeenCalled();
  collectionSync.mockRestore();
  userSync.mockRestore();

  await enterEditMode(user);
  await user.click(screen.getByRole('button', { name: commonText.cancel() }));
}

export const findDefaultStat = (category: string, item: string): DefaultStat =>
  defaultLayoutGenerated[0].categories
    .flatMap(({ items }) => items)
    .find(
      (stat): stat is DefaultStat =>
        stat.type === 'DefaultStat' &&
        stat.categoryName === category &&
        stat.itemName === item
    )!;

export const queryStatButton = (dialog: HTMLElement, label: string) =>
  within(dialog)
    .queryAllByRole('button')
    .find((button) => button.firstElementChild?.textContent === label);

export async function addStat(user: User, stat: DefaultStat): Promise<void> {
  const dialog = await openChooseStatisticsDialog(user);
  await user.click(queryStatButton(dialog, stat.label)!);
}

export const getRemoveButtons = (categoryIndex: number): RA<HTMLElement> =>
  within(getCategoryInputs()[categoryIndex].closest('li')!).getAllByRole(
    'button',
    { name: commonText.remove() }
  );
