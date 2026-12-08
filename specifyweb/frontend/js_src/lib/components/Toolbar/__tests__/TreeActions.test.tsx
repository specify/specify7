import { fireEvent, screen } from '@testing-library/react';
import React from 'react';

import { headerText } from '../../../localization/header';
import { treeText } from '../../../localization/tree';
import { mount } from '../../../tests/reactUtils';
import { ajax } from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import { TreeActionsDropdown } from '../TreeActions';

jest.mock('../../../utils/ajax', () => ({ ajax: jest.fn() }));
jest.mock('../../Permissions/helpers', () => ({
  hasPermission: (_resource: string, action: string) =>
    action === 'rebuild_fullname',
}));

test('reports rebuilt counts and shows a separate message for zero changes', async () => {
  const changed = { accepted: 3, synonyms: 2, total: 5 };
  const unchanged = { accepted: 0, synonyms: 0, total: 0 };
  for (const counts of [changed, unchanged])
    jest.mocked(ajax).mockResolvedValueOnce({
      status: Http.OK,
      data: { success: true, rebuild_synonyms: true, changed: counts },
      response: new Response(undefined, { status: Http.OK }),
    });

  const { user } = mount(
    <TreeActionsDropdown treeName="Taxon" treeDefinition={{ get: () => 7 }} />
  );
  await user.click(
    screen.getByRole('button', { name: headerText.treeOptions() })
  );
  const rebuild = await screen.findByRole('button', {
    name: treeText.rebuildNamesSynonyms(),
  });

  await user.click(rebuild);
  expect(
    await screen.findByText(treeText.rebuildResult(changed))
  ).toBeVisible();

  await user.click(rebuild);
  expect(await screen.findByText(treeText.noFullNamesUpdated())).toBeVisible();
});

test('positions the popup within the viewport and keeps focus in the dialog', async () => {
  const { user } = mount(
    <div role="dialog">
      <TreeActionsDropdown treeName="Taxon" treeDefinition={{ get: () => 7 }} />
    </div>
  );
  const cog = screen.getByRole('button', { name: headerText.treeOptions() });
  const bounds = jest.spyOn(cog, 'getBoundingClientRect').mockReturnValue({
    ...cog.getBoundingClientRect(),
    top: 100,
    bottom: 128,
    right: 400,
  });
  const scrollX = jest.replaceProperty(window, 'scrollX', 50);
  const scrollY = jest.replaceProperty(window, 'scrollY', 100);
  const height = jest
    .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
    .mockReturnValue(500);

  try {
    await user.tab();
    expect(cog).toHaveFocus();
    await user.keyboard('{Enter}');
    const popup = screen.getByRole('group', { name: headerText.treeOptions() });
    expect(screen.getByRole('dialog')).toContainElement(popup);
    expect(popup).toHaveStyle({ top: '132px', left: '400px' });
    expect(
      screen.getByRole('button', { name: treeText.rebuildNames() })
    ).toHaveFocus();

    bounds.mockReturnValue({
      ...cog.getBoundingClientRect(),
      top: window.innerHeight - 40,
      bottom: window.innerHeight - 12,
    });
    fireEvent(window, new Event('resize'));
    expect(popup).toHaveStyle({ bottom: '44px', top: 'auto' });

    height.mockReturnValue(window.innerHeight);
    fireEvent(window, new Event('resize'));
    expect(popup).toHaveStyle({ maxHeight: `${window.innerHeight - 44}px` });
    expect(popup).toHaveClass('overflow-y-auto');

    await user.keyboard('{Escape}');
    expect(popup).not.toBeInTheDocument();
    expect(cog).toHaveFocus();
  } finally {
    height.mockRestore();
    scrollX.restore();
    scrollY.restore();
  }
});
