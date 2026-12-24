import { screen, within } from '@testing-library/react';

import { commonText } from '../../../localization/common';
import { statsText } from '../../../localization/stats';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import * as filePicker from '../../Molecules/FilePicker';
import {
  enterEditMode,
  getCurrentPageName,
  getStatInputs,
  mockStatsRequests,
  renderEmptyStatsPage,
} from './statsPageTestUtils';

requireContext();
mockStatsRequests();

const sidebar = () =>
  within(screen.getByRole('navigation', { name: statsText.statistics() }));

test('a category search leaves the page alone until a result is selected', async () => {
  const { user } = await renderEmptyStatsPage();
  const search = sidebar().getByRole('searchbox');
  await user.type(search, statsText.curation());
  expect(
    sidebar().queryByRole('heading', { name: statsText.shared() })
  ).toBeNull();
  expect(
    screen.getByRole('heading', { name: statsText.holdings() })
  ).toBeInTheDocument();

  await user.click(
    sidebar().getByRole('button', { name: statsText.curation() })
  );
  expect(
    screen.getByRole('heading', { name: statsText.curation() }).closest('li')
  ).toHaveFocus();
  await user.clear(search);
  expect(getCurrentPageName(statsText.private())).toBe(statsText.personal());
  expect(
    sidebar().queryByRole('button', { name: statsText.curation() })
  ).toBeNull();
});

test('stat matches show their category and jump to the row without opening a query', async () => {
  const { user } = await renderEmptyStatsPage();
  const search = sidebar().getByRole('searchbox');
  await user.type(search, 'OBJECTS   collection');
  const name = statsText.collectionObjectsCataloged();
  const result = sidebar().getByRole('button', {
    name: `${name} ${statsText.curation()}`,
  });
  expect(
    sidebar().getByRole('button', { name: statsText.collection() })
  ).toHaveAttribute('aria-current', 'page');
  await user.click(result);
  expect(document.activeElement).toHaveTextContent(name);
  expect(document.activeElement?.tagName).toBe('LI');
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.clear(search);
  expect(getCurrentPageName(statsText.private())).toBe(statsText.personal());
});

test('the dropdown includes a loaded preparation name with its page and category', async () => {
  const { user, sharedLayout } = await renderEmptyStatsPage();
  const page = sharedLayout[0];
  const category = page.categories.find(({ items }) =>
    items.some(({ label }) => label === 'EtOH')
  )!;
  await user.type(sidebar().getByRole('searchbox'), 'etoh');
  await user.selectOptions(
    sidebar().getByRole('combobox'),
    sidebar().getByRole('option', {
      name: `${page.label} › ${category.label} › EtOH`,
    })
  );
  expect(document.activeElement).toHaveTextContent('EtOH');
  expect(document.activeElement).not.toHaveTextContent('C&S');
});

test('search follows renamed stats and focuses the correct input in edit mode', async () => {
  const { user } = await renderEmptyStatsPage();
  await enterEditMode(user);
  const input = getStatInputs(0)[1];
  await user.clear(input);
  await user.type(input, 'Pinned insects');
  await user.type(sidebar().getByRole('searchbox'), 'insects');
  await user.click(sidebar().getByRole('button', { name: /Pinned insects/u }));
  expect(input).toHaveFocus();
});

describe('a category with more than four statistics', () => {
  overrideAjax(
    '/stats/collection/preparations/',
    Object.fromEntries(
      ['Skull', 'Skeleton', 'Bone', 'Tissue', 'Antler'].map((label) => [
        label,
        { lots: 3, total: 5 },
      ])
    ),
    {},
    true
  );

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('collapsed values are exported and selecting a match reveals the row', async () => {
    const download = jest
      .spyOn(filePicker, 'downloadFile')
      .mockResolvedValue(undefined);
    const { user } = await renderEmptyStatsPage();
    const row = screen.getByText('Antler');
    expect(row).not.toBeVisible();
    await user.click(
      screen.getByRole('button', { name: statsText.downloadAsTSV() })
    );
    expect(download.mock.calls[0][1]).toContain('Antler\t3 / 5');
    const search = sidebar().getByRole('searchbox');
    await user.type(search, 'antler');
    const match = sidebar().getByRole('button', { name: /Antler/u });
    await user.click(match);
    expect(row).toBeVisible();
    expect(screen.getByRole('button', { name: 'Antler 3 / 5' })).toBeEnabled();
    await user.click(
      screen.getByRole('button', { name: commonText.collapse() })
    );
    expect(row).not.toBeVisible();
    await user.click(match);
    expect(row).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
