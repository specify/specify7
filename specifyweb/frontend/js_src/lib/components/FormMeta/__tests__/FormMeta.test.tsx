import { screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { formsText } from '../../../localization/forms';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { tables } from '../../DataModel/tables';
import { ResourceView } from '../../Forms/ResourceView';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';

requireContext();

// [FormMeta] Open Form Meta from the main form
test('opens Form Meta on the main form', async () => {
  const { user } = mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <div id="portal-root" />
        <ResourceView
          dialog={false}
          isDependent={false}
          isSubForm={false}
          resource={new tables.Collector.Resource()}
          onAdd={undefined}
          onClose={jest.fn()}
          onDeleted={undefined}
          onSaved={undefined}
        />
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );

  const header = within(screen.getByRole('banner'));
  await user.click(header.getByRole('button', { name: formsText.formMeta() }));
  const dialog = within(
    await screen.findByRole('dialog', { name: tables.Collector.label })
  );
  expect(
    dialog.getByRole('heading', { name: formsText.formConfiguration() })
  ).toBeVisible();
  expect(
    dialog.queryByRole('heading', { name: formsText.subviewConfiguration() })
  ).not.toBeInTheDocument();
});
