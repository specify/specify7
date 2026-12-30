import { screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { interactionsText } from '../../../localization/interactions';
import { wbPlanText } from '../../../localization/wbPlan';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import * as ajaxModule from '../../../utils/ajax';
import type { RA } from '../../../utils/types';
import { LoadingContext } from '../../Core/Contexts';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import * as resources from '../../DataModel/resource';
import { tables } from '../../DataModel/tables';
import type { CollectionObject } from '../../DataModel/types';
import { autoGenerateViewDefinition } from '../../Forms/generateFormDefinition';
import { SaveButton } from '../../Forms/Save';
import * as views from '../../Forms/useViewDefinition';
import { RecordSetWrapper } from '../../FormSliders/RecordSet';
import { userPreferences } from '../../Preferences/userPreferences';
import {
  SetUnloadProtectsContext,
  UnloadProtectsContext,
} from '../../Router/UnloadProtect';
import { FormMeta } from '../index';

requireContext();

let originalPreferences: ReturnType<typeof userPreferences.getRaw>;
beforeEach(() => {
  originalPreferences = userPreferences.getRaw();
  userPreferences.setRaw({});
});

afterEach(() => {
  jest.restoreAllMocks();
  userPreferences.setRaw(originalPreferences);
});

type User = ReturnType<typeof mount>['user'];
type Copy = SpecifyResource<CollectionObject>;
type Copies = RA<Copy>;
const originalRemarks = 'Original remarks';

function mountForm(children: React.ReactNode): User {
  return mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <SetUnloadProtectsContext.Provider value={jest.fn()}>
          <LoadingContext.Provider value={jest.fn()}>
            {children}
          </LoadingContext.Provider>
        </SetUnloadProtectsContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  ).user;
}

async function openFormMeta(
  onAdd: (copies: Copies) => void = jest.fn()
): Promise<User> {
  const resource = new tables.CollectionObject.Resource({
    id: 1,
    remarks: originalRemarks,
    text1: 'Flowering',
  });
  const user = mountForm(
    <>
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
    </>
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

const savedSet = { id: 42, resource_uri: '/api/specify/recordset/42/' };
const original = {
  id: 11,
  catalognumber: '000000011',
  resource_uri: '/api/specify/collectionobject/11/',
};
const bulkCopies = [
  {
    id: 13,
    catalognumber: '000000013',
    resource_uri: '/api/specify/collectionobject/13/',
  },
  {
    id: 12,
    catalognumber: '000000012',
    resource_uri: '/api/specify/collectionobject/12/',
  },
];
overrideAjax(original.resource_uri, original);
overrideAjax('/delete_blockers/delete_blockers/collectionobject/11/?limit=40', {
  results: [],
  next: [],
});
overrideAjax('/delete_blockers/count/collectionobject/11/', {
  results: [],
  total_count: 0,
});
const bulkCopy = jest.fn(() => bulkCopies);
overrideAjax('/bulk_copy/bulk/collectionobject/', bulkCopy, {
  method: 'POST',
});
const createSet = jest.fn(() => savedSet);
overrideAjax('/api/specify/recordset/', createSet, { method: 'POST' });
overrideAjax(savedSet.resource_uri, savedSet, { method: 'PUT' });
overrideAjax(
  '/api/specify/recordsetitem/',
  { id: 1, resource_uri: '/api/specify/recordsetitem/1/' },
  { method: 'POST' }
);

function Destination(): JSX.Element {
  return <output>{useLocation().pathname}</output>;
}

async function openBulkSettings(): Promise<{
  readonly user: User;
  readonly setting: HTMLElement;
  readonly carry: (amount?: '1' | '2') => Promise<void>;
  readonly create: jest.SpyInstance;
}> {
  const recordSet = new tables.RecordSet.Resource();
  const resource = new tables.CollectionObject.Resource({ id: original.id });
  bulkCopy.mockClear();
  createSet.mockClear();
  const create = jest.spyOn(resources, 'createResource');
  jest
    .spyOn(views, 'useViewDefinition')
    .mockReturnValue(
      autoGenerateViewDefinition(tables.CollectionObject, 'form', 'edit', [
        'remarks',
      ])
    );
  const user = mountForm(
    <Routes>
      <Route
        element={
          <RecordSetWrapper
            recordSet={recordSet}
            resource={resource}
            onClose={jest.fn()}
          />
        }
        path="/"
      />
      <Route element={<Destination />} path="*" />
    </Routes>
  );
  await user.click(
    await screen.findByRole('button', { name: formsText.formMeta() })
  );
  await user.click(
    screen.getByRole('checkbox', { name: formsText.carryForwardEnabled() })
  );
  await user.click(
    screen.getByRole('checkbox', { name: formsText.bulkCarryForwardEnabled() })
  );
  const setting = screen.getByRole('checkbox', {
    name: formsText.createRecordSetOnBulkCarryForward(),
  });
  const carry = async (amount: '1' | '2' = '2'): Promise<void> => {
    await user.click(screen.getByRole('button', { name: commonText.close() }));
    const count = screen.getByRole('spinbutton', {
      name: formsText.bulkCarryForwardCount(),
    });
    if (amount === '2')
      await user.type(count, amount, {
        initialSelectionStart: 0,
        initialSelectionEnd: 1,
      });
    expect(count).toHaveDisplayValue(amount);
    await user.click(
      screen.getByRole('button', { name: formsText.carryForward() })
    );
  };
  return { user, setting, carry, create };
}

// [FormMeta] Create a record set with the original and both copies
test('creates a record set when checked', async () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const { user, setting, carry, create } = await openBulkSettings();
  await user.click(setting);
  await carry();
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      '/specify/record-set/42/'
    )
  );
  expect(createSet).toHaveBeenCalledTimes(1);
  expect(create.mock.calls).toEqual(
    [original.id, bulkCopies[1].id, bulkCopies[0].id].map((recordId) => [
      'RecordSetItem',
      { recordId, recordSet: savedSet.resource_uri },
    ])
  );
  const body = await waitFor(() => {
    const update = ajax.mock.calls.find(
      ([url, { method }]) => url === savedSet.resource_uri && method === 'PUT'
    );
    expect(update).toBeDefined();
    return update?.[1].body;
  });
  expect(typeof body === 'string' ? JSON.parse(body) : body).toHaveProperty(
    'name',
    `${tables.CollectionObject.label} Batch ${original.catalognumber} - ${bulkCopies[0].catalognumber}`
  );
});

// [FormMeta] Open the last copy without creating a record set
test('skips the record set when unchecked', async () => {
  const { user, setting, carry, create } = await openBulkSettings();
  await user.click(setting);
  expect(setting).toBeChecked();
  await user.click(setting);
  await carry();
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      '/specify/view/collectionobject/12/'
    )
  );
  expect(createSet).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

// [FormMeta] Keep a single copy out of a record set even when checked
test('opens a single copy as a new record', async () => {
  const { user, setting, carry, create } = await openBulkSettings();
  await user.click(setting);
  expect(setting).toBeChecked();
  await carry('1');
  await expect(screen.findByRole('status')).resolves.toHaveTextContent(
    '/specify/view/collectionobject/new/'
  );
  expect(bulkCopy).not.toHaveBeenCalled();
  expect(createSet).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});
