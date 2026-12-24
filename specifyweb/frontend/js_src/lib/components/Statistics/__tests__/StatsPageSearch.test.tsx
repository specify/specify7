import { screen, within } from '@testing-library/react';

import { commonText } from '../../../localization/common';
import { interactionsText } from '../../../localization/interactions';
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
  const search = sidebar().getByRole('combobox');
  await user.type(search, statsText.curation());
  expect(
    sidebar().getByRole('button', { name: statsText.collection() })
  ).toHaveAttribute('aria-current', 'page');
  expect(
    screen.getByRole('heading', { name: statsText.holdings() })
  ).toBeInTheDocument();

  await user.click(
    sidebar().getByRole('option', {
      name: `${statsText.curation()} ${statsText.private()} › ${statsText.personal()}`,
    })
  );
  expect(
    screen.getByRole('heading', { name: statsText.curation() }).closest('li')
  ).toHaveFocus();
  expect(search).toHaveValue('');
  expect(getCurrentPageName(statsText.private())).toBe(statsText.personal());
  expect(sidebar().queryByRole('listbox')).not.toBeInTheDocument();
});

test('the search dropdown supports arrow keys and dismisses without changing pages', async () => {
  const { user } = await renderEmptyStatsPage();
  const search = sidebar().getByRole('combobox');
  await user.type(search, 'collection');
  const options = sidebar().getAllByRole('option');
  expect(options[0]).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{ArrowDown}');
  expect(search).toHaveAttribute('aria-activedescendant', options[1].id);
  expect(options[1]).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{ArrowUp}{Escape}');
  expect(search).toHaveFocus();
  expect(search).toHaveValue('');
  expect(search).toHaveAttribute('aria-expanded', 'false');
  await user.type(search, 'nonexistent-stat');
  expect(sidebar().getByRole('status')).toHaveTextContent(
    commonText.noResults()
  );
  await user.tab();
  expect(sidebar().queryByRole('listbox')).not.toBeInTheDocument();
  expect(getCurrentPageName()).toBe(statsText.collection());
});

test('stat matches show their category and jump to the row without opening a query', async () => {
  const { user } = await renderEmptyStatsPage();
  const search = sidebar().getByRole('combobox');
  await user.type(search, 'OBJECTS   collection');
  const name = statsText.collectionObjectsCataloged();
  const result = sidebar().getByRole('option', {
    name: `${name} ${statsText.private()} › ${statsText.personal()} › ${statsText.curation()}`,
  });
  expect(
    sidebar().getByRole('button', { name: statsText.collection() })
  ).toHaveAttribute('aria-current', 'page');
  await user.click(result);
  expect(document.activeElement).toHaveTextContent(name);
  expect(document.activeElement?.tagName).toBe('LI');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(search).toHaveValue('');
  expect(getCurrentPageName(statsText.private())).toBe(statsText.personal());
});

test('the dropdown includes a loaded preparation name with its page and category', async () => {
  const { user, sharedLayout } = await renderEmptyStatsPage();
  const page = sharedLayout[0];
  const category = page.categories.find(({ items }) =>
    items.some(({ label }) => label === 'EtOH')
  )!;
  await user.type(sidebar().getByRole('combobox'), 'etoh');
  expect(
    sidebar().getByRole('option', {
      name: `EtOH ${statsText.shared()} › ${page.label} › ${category.label}`,
    })
  ).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{Enter}');
  expect(document.activeElement).toHaveTextContent('EtOH');
  expect(document.activeElement).not.toHaveTextContent('C&S');
});

test('editing keeps the list scrollable and search focuses renamed rows without submitting', async () => {
  const { user } = await renderEmptyStatsPage();
  const list = screen.getByRole('list', { name: statsText.holdings() });
  await enterEditMode(user);
  expect(screen.getByRole('list', { name: statsText.holdings() })).toBe(list);
  expect(list).toHaveClass('overflow-y-auto');
  const input = getStatInputs(0)[1];
  await user.clear(input);
  await user.type(input, 'Pinned insects');
  await user.type(sidebar().getByRole('combobox'), 'insects');
  expect(
    sidebar().getByRole('option', { name: /Pinned insects/u })
  ).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(input).toHaveFocus();
  expect(
    screen.getByRole('button', { name: commonText.save() })
  ).toBeInTheDocument();
});

describe('a long category', () => {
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

  test('scrollable rows are exported and a search match focuses the row', async () => {
    const download = jest
      .spyOn(filePicker, 'downloadFile')
      .mockResolvedValue(undefined);
    const { user } = await renderEmptyStatsPage();
    const list = screen.getByRole('list', {
      name: interactionsText.preparations(),
    });
    expect(list).toHaveClass('overflow-y-auto');
    const rows = within(list).getAllByRole('listitem');
    expect(
      within(list).getByRole('button', { name: 'Antler 3 / 5' })
    ).toBeEnabled();
    await user.click(
      screen.getByRole('button', { name: statsText.downloadAsTSV() })
    );
    expect(download.mock.calls[0][1]).toContain('Antler\t3 / 5');
    const search = sidebar().getByRole('combobox');
    await user.type(search, 'antler');
    await user.click(sidebar().getByRole('option', { name: /Antler/u }));
    expect(rows.at(-1)).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
