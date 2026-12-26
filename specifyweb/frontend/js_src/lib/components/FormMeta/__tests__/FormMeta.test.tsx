import { screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { LoadingContext } from '../../Core/Contexts';
import { tables } from '../../DataModel/tables';
import type { FormType } from '../../FormParse';
import { ResourceView } from '../../Forms/ResourceView';
import { SubView } from '../../Forms/SubView';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';

requireContext();

afterEach(() => {
  jest.restoreAllMocks();
});

const mountForm = (form: Readonly<JSX.Element>): ReturnType<typeof mount> =>
  mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <div id="portal-root" />
        <LoadingContext.Provider value={jest.fn()}>
          {form}
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );

function mountCollectors(formType: FormType): ReturnType<typeof mount> {
  const event = new tables.CollectingEvent.Resource({
    collectors: [
      { remarks: 'First collector' },
      { remarks: 'Second collector' },
    ],
  });
  return mountForm(
    <SubView
      formType={formType}
      icon={undefined}
      isButton={false}
      parentFormType="form"
      parentResource={event}
      relationship={tables.CollectingEvent.strictGetRelationship('collectors')}
      sortField={undefined}
      viewName="Collectors"
    />
  );
}

async function expectSubviewSettings(selectedType: string): Promise<void> {
  const dialog = within(
    await screen.findByRole('dialog', { name: tables.Collector.label })
  );
  expect(
    dialog.getByRole('heading', { name: formsText.subviewConfiguration() })
  ).toBeVisible();
  expect(
    dialog.getByRole('option', { name: selectedType, selected: true })
  ).toBeInTheDocument();
}

// [FormMeta] Open Form Meta from the main form
test('opens Form Meta on the main form', async () => {
  const { user } = mountForm(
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

// [FormMeta] Open Form Meta from a subform
test('opens Form Meta on a subform', async () => {
  const { user } = mountCollectors('form');
  const button = await screen.findByRole('button', {
    name: formsText.formMeta(),
  });
  expect(screen.getByRole('group')).toContainElement(button);
  await user.click(button);
  await expectSubviewSettings(formsText.subForm());
});

// [FormMeta] Open Form Meta from an expanded grid row
test('opens Form Meta on an expanded grid row', async () => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const { user } = mountCollectors('formTable');
  const first = within(
    await screen.findByRole('row', { name: /First collector/u })
  );
  const second = within(
    await screen.findByRole('row', { name: /Second collector/u })
  );
  const meta = { name: formsText.formMeta() };
  expect(second.queryByRole('button', meta)).not.toBeInTheDocument();
  await user.click(second.getByRole('button', { name: commonText.expand() }));
  expect(first.queryByRole('button', meta)).not.toBeInTheDocument();
  await user.click(second.getByRole('button', meta));

  await expectSubviewSettings(formsText.formTable());
});
