import { screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { interactionsText } from '../../../localization/interactions';
import { wbPlanText } from '../../../localization/wbPlan';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import type { RA } from '../../../utils/types';
import { LoadingContext } from '../../Core/Contexts';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { tables } from '../../DataModel/tables';
import type { CollectionObject } from '../../DataModel/types';
import { SaveButton } from '../../Forms/Save';
import { userPreferences } from '../../Preferences/userPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { FormMeta } from '../index';

requireContext();

let originalPreferences: ReturnType<typeof userPreferences.getRaw>;
beforeEach(() => {
  originalPreferences = userPreferences.getRaw();
  userPreferences.setRaw({});
});

afterEach(() => {
  userPreferences.setRaw(originalPreferences);
});

type User = ReturnType<typeof mount>['user'];
type Copy = SpecifyResource<CollectionObject>;
type Copies = RA<Copy>;
const originalRemarks = 'Original remarks';

async function openFormMeta(
  onAdd: (copies: Copies) => void = jest.fn()
): Promise<User> {
  const resource = new tables.CollectionObject.Resource({
    id: 1,
    remarks: originalRemarks,
    text1: 'Flowering',
  });
  const { user } = mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={jest.fn()}>
          <FormMeta
            enableKeyboardShortcut={false}
            resource={resource}
            viewDescription={undefined}
          />
          <SaveButton
            form={document.createElement('form')}
            resource={resource}
            onAdd={onAdd}
          />
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );
  await user.click(screen.getByRole('button', { name: formsText.formMeta() }));
  return user;
}

// [FormMeta] Hide and show the Clone button
test('toggles the Clone button', async () => {
  const user = await openFormMeta();
  const setting = screen.getByRole('checkbox', {
    name: formsText.cloneButtonEnabled(),
  });
  const clone = { name: formsText.clone() };
  expect(screen.getByRole('button', clone)).toBeVisible();
  await user.click(setting);
  expect(screen.queryByRole('button', clone)).not.toBeInTheDocument();
  await user.click(setting);
  expect(screen.getByRole('button', clone)).toBeVisible();
});

// [FormMeta] Show and hide Carry Forward and its bulk settings
test('toggles the Carry Forward button', async () => {
  const user = await openFormMeta();
  const setting = screen.getByRole('checkbox', {
    name: formsText.carryForwardEnabled(),
  });
  const carry = { name: formsText.carryForward() };
  const bulk = { name: formsText.bulkCarryForwardEnabled() };
  expect(screen.queryByRole('button', carry)).not.toBeInTheDocument();
  await user.click(setting);
  expect(screen.getByRole('button', carry)).toBeVisible();
  expect(screen.getByRole('checkbox', bulk)).toBeVisible();
  await user.click(setting);
  expect(screen.queryByRole('button', carry)).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox', bulk)).not.toBeInTheDocument();
});

// [FormMeta] Toggle Add without hiding Clone
test('toggles the Add button', async () => {
  const user = await openFormMeta();
  const setting = screen.getByRole('checkbox', {
    name: formsText.addButtonEnabled(),
  });
  const add = { name: commonText.add() };
  expect(screen.getByRole('button', add)).toBeVisible();
  await user.click(setting);
  expect(screen.queryByRole('button', add)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: formsText.clone() })).toBeVisible();
  await user.click(setting);
  expect(screen.getByRole('button', add)).toBeVisible();
});

async function openCarryForward(): Promise<{
  readonly user: User;
  readonly copy: (action?: string) => Promise<Copy>;
}> {
  let copies: Copies = [];
  const user = await openFormMeta((records) => {
    copies = records;
  });
  await user.click(
    screen.getByRole('checkbox', { name: formsText.carryForwardEnabled() })
  );
  await user.click(
    screen.getByRole('button', {
      name: formsText.carryForwardSettingsDescription(),
    })
  );
  const copy = async (
    action: string = formsText.carryForward()
  ): Promise<Copy> => {
    const settings = screen.getByRole('dialog', {
      name: formsText.carryForwardTableSettingsDescription({
        tableName: tables.CollectionObject.label,
      }),
    });
    await user.click(
      within(settings).getByRole('button', { name: commonText.close() })
    );
    await user.click(screen.getByRole('button', { name: commonText.close() }));
    await user.click(screen.getByRole('button', { name: action }));
    await waitFor(() => expect(copies).toHaveLength(1));
    return copies[0];
  };
  return { user, copy };
}

// [FormMeta] Carry forward the selected fields and leave out Remarks
test('excludes unchecked fields from the copy', async () => {
  const { user, copy } = await openCarryForward();
  const remarks = tables.CollectionObject.strictGetLiteralField('remarks');
  const checkbox = screen.getByRole('checkbox', { name: remarks.label });
  expect(checkbox).toBeChecked();
  await user.click(checkbox);
  const record = await copy();
  expect(record.get('remarks')).toBeUndefined();
  expect(record.get('text1')).toBe('Flowering');
});

// [FormMeta] Leave out a hidden field without clearing Remarks
test('honors the selection for a hidden field', async () => {
  const { user, copy } = await openCarryForward();
  const field = tables.CollectionObject.strictGetLiteralField('text1');
  expect(
    screen.queryByRole('checkbox', { name: field.label })
  ).not.toBeInTheDocument();
  const reveal = screen.getByRole('checkbox', {
    name: wbPlanText.revealHiddenFormFields(),
  });
  await user.click(reveal);
  await user.click(screen.getByRole('checkbox', { name: field.label }));
  await user.click(reveal);
  const record = await copy();
  expect(record.get('text1')).toBeUndefined();
  expect(record.get('remarks')).toBe(originalRemarks);
});

// [FormMeta] Carry forward a field selected again after Deselect All
test('copies a reselected field', async () => {
  const { user, copy } = await openCarryForward();
  await user.click(
    screen.getByRole('checkbox', { name: wbPlanText.revealHiddenFormFields() })
  );
  await user.click(
    screen.getByRole('button', { name: interactionsText.deselectAll() })
  );
  const field = tables.CollectionObject.strictGetLiteralField('text1');
  const checkbox = screen.getByRole('checkbox', { name: field.label });
  expect(checkbox).not.toBeChecked();
  await user.click(checkbox);
  const record = await copy();
  expect(record.get('text1')).toBe('Flowering');
  expect(record.get('remarks')).toBeUndefined();
});

// [FormMeta] Clone still copies fields excluded from Carry Forward
test('keeps unchecked fields when cloning', async () => {
  const { user, copy } = await openCarryForward();
  const remarks = tables.CollectionObject.strictGetLiteralField('remarks');
  const checkbox = screen.getByRole('checkbox', { name: remarks.label });
  await user.click(checkbox);
  expect(checkbox).not.toBeChecked();
  const record = await copy(formsText.clone());
  expect(record.isNew()).toBe(true);
  expect(record.get('remarks')).toBe(originalRemarks);
});
