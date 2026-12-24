import { renderHook, screen, waitFor } from '@testing-library/react';

import { commonText } from '../../../localization/common';
import { queryText } from '../../../localization/query';
import { statsText } from '../../../localization/stats';
import { requireContext } from '../../../tests/helpers';
import * as filePicker from '../../Molecules/FilePicker';
import * as permissions from '../../Permissions/helpers';
import { useStatValueLoad } from '../hooks';
import {
  addPage,
  addSharedPage,
  enterEditMode,
  getCategoryInputs,
  getCurrentPageName,
  getPageButtons,
  getPageNames,
  getStatInputs,
  mockStatsRequests,
  renderEmptyStatsPage,
} from './statsPageTestUtils';

requireContext();
mockStatsRequests();

afterEach(() => {
  jest.restoreAllMocks();
});

const move = (label: string, value: string): HTMLElement =>
  screen.getByRole('button', { name: commonText.colonLine({ label, value }) });

test('moving a page keeps it selected and saves the new order across remounts', async () => {
  const { user, remount, sharedLayout } = await renderEmptyStatsPage();
  const first = sharedLayout[0].label;
  const second = 'New page';
  await addSharedPage(user, second);
  expect(move(queryText.moveUp(), first)).toBeDisabled();
  expect(move(queryText.moveDown(), second)).toBeDisabled();

  await user.click(move(queryText.moveUp(), second));
  expect(getCurrentPageName()).toBe(second);
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  remount();
  expect(getPageNames(statsText.shared())).toEqual([second, first]);
  expect(getCurrentPageName()).toBe(second);
});

test('reordered categories and statistics retain their values and configuration in display and export order', async () => {
  const download = jest
    .spyOn(filePicker, 'downloadFile')
    .mockResolvedValue(undefined);
  const { user, sharedLayout, getSharedLayout, remount } =
    await renderEmptyStatsPage();
  const [holdings, preparations] = sharedLayout[0].categories;
  const [cleared, ethanol] = preparations.items;
  await enterEditMode(user);
  await user.click(move(queryText.moveDown(), holdings.label));
  await user.click(move(queryText.moveUp(), ethanol.label));
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  remount();

  expect(getSharedLayout()![0].categories.slice(0, 2)).toEqual([
    { ...preparations, items: [ethanol, cleared] },
    holdings,
  ]);
  await enterEditMode(user);
  expect(getCategoryInputs()[0]).toHaveValue(preparations.label);
  expect(getStatInputs(0)[0]).toHaveValue(ethanol.label);
  await user.click(
    screen.getByRole('button', { name: statsText.downloadAsTSV() })
  );
  const [, firstRow, secondRow] = String(download.mock.calls[0][1]).split('\n');
  expect([firstRow, secondRow]).toEqual([
    `${preparations.label}\tEtOH\t176 / 985`,
    `${preparations.label}\tC&S\t826 / 430`,
  ]);
});

test('cancel restores the page, category and statistic order', async () => {
  const { user, getSharedLayout } = await renderEmptyStatsPage();
  await addSharedPage(user, 'Summary');
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  await user.click(getPageButtons(statsText.shared())[0]);
  const original = getSharedLayout()!;
  await enterEditMode(user);
  await user.click(move(queryText.moveUp(), 'Summary'));
  expect(getCurrentPageName()).toBe(original[0].label);
  await user.click(move(queryText.moveDown(), statsText.holdings()));
  await user.click(move(queryText.moveDown(), 'C&S'));
  await user.click(screen.getByRole('button', { name: commonText.cancel() }));
  expect(getSharedLayout()).toEqual(original);
  expect(getCurrentPageName()).toBe(original[0].label);
});

test('a missing result after a move cannot remove the statistic in the old position', async () => {
  const missing = jest.fn().mockResolvedValue(null);
  const load = jest.fn();
  const first = jest.fn();
  const second = jest.fn();
  const { rerender } = renderHook(
    (remove) => useStatValueLoad(undefined, missing, load, remove),
    { initialProps: first }
  );
  rerender(second);
  await waitFor(() => expect(second).toHaveBeenCalledTimes(1));
  expect(first).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
});

test('users without shared edit permission can reorder only their private layout', async () => {
  const original = permissions.hasPermission;
  jest
    .spyOn(permissions, 'hasPermission')
    .mockImplementation(
      (resource, action, collectionId) =>
        resource !== '/preferences/statistics' &&
        original(resource, action, collectionId)
    );
  const { user, sharedLayout, getSharedLayout, getPersonalLayout } =
    await renderEmptyStatsPage();
  await user.click(getPageButtons(statsText.personal())[0]);
  await addPage(user, 'My page', statsText.personal());
  await user.click(move(queryText.moveUp(), 'My page'));
  await user.click(getPageButtons(statsText.shared())[0]);
  [sharedLayout[0].label, statsText.holdings(), 'C&S'].forEach((value) => {
    expect(
      screen.queryByRole('button', {
        name: commonText.colonLine({ label: queryText.moveDown(), value }),
      })
    ).not.toBeInTheDocument();
  });

  await user.click(screen.getByRole('button', { name: commonText.save() }));
  expect(getPersonalLayout()![0].label).toBe('My page');
  expect(getSharedLayout()).toEqual(sharedLayout);
});
