import React from 'react';

import { formsText } from '../../../localization/forms';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { tables } from '../../DataModel/tables';
import { userPreferences } from '../../Preferences/userPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { CarryForwardConfig } from '../CarryForward';

requireContext();

const originalPreferences = userPreferences.getRaw();

beforeEach(() => {
  userPreferences.set('form', 'preferences', 'enableCarryForward', [
    'CollectionObject',
  ]);
  userPreferences.set('form', 'preferences', 'enableBukCarryForward', []);
  userPreferences.set('form', 'preferences', 'enableBulkCarryForwardRange', []);
  userPreferences.set(
    'form',
    'preferences',
    'bulkCarryForwardShowHidden',
    false
  );
});

afterEach(() => {
  userPreferences.setRaw(originalPreferences);
});

const renderCarryForward = () =>
  mount(
    <UnloadProtectsContext.Provider value={[]}>
      <CarryForwardConfig
        isBulkConfig
        parentTable={undefined}
        table={tables.CollectionObject}
        type="button"
      />
    </UnloadProtectsContext.Provider>
  );

// [FormMeta] Toggle bulk carry forward options
test('toggles bulk carry forward options', async () => {
  const { getByRole, user } = renderCarryForward();
  const count = getByRole('checkbox', {
    name: formsText.bulkCarryForwardEnabled(),
  });
  const range = getByRole('checkbox', {
    name: formsText.bulkCarryForwardRangeEnabled(),
  });

  expect(count).not.toBeChecked();
  expect(range).not.toBeChecked();

  await user.click(count);
  expect(count).toBeChecked();
  expect(
    userPreferences.get('form', 'preferences', 'enableBukCarryForward')
  ).toContain('CollectionObject');

  await user.click(range);
  expect(range).toBeChecked();
  expect(count).not.toBeChecked();
  expect(
    userPreferences.get('form', 'preferences', 'enableBulkCarryForwardRange')
  ).toContain('CollectionObject');
  expect(
    userPreferences.get('form', 'preferences', 'enableBukCarryForward')
  ).not.toContain('CollectionObject');

  await user.click(range);
  expect(range).not.toBeChecked();
  expect(
    userPreferences.get('form', 'preferences', 'enableBulkCarryForwardRange')
  ).not.toContain('CollectionObject');
});
