import { screen } from '@testing-library/react';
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
    <>
      <div id="portal-root" />
      <TreeActionsDropdown treeName="Taxon" treeDefinition={{ get: () => 7 }} />
    </>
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
