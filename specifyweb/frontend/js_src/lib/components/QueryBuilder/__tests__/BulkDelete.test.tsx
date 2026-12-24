import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { queryText } from '../../../localization/query';
import { resourcesText } from '../../../localization/resources';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { tables } from '../../DataModel/tables';
import {
  SetUnloadProtectsContext,
  UnloadProtectsContext,
} from '../../Router/UnloadProtect';
import { QueryBulkDelete } from '../BulkDelete';

requireContext();

jest.mock('../../Permissions/helpers', () => ({
  ...jest.requireActual('../../Permissions/helpers'),
  hasTablePermission: (): boolean => true,
}));

overrideAjax('/api/specify/collectionobject/1/', {
  id: 1,
  catalogNumber: '000000123',
});
overrideAjax('/delete_blockers/delete_blockers/collectionobject/1/?limit=40', {
  results: [],
  next: [],
});
overrideAjax('/delete_blockers/count/collectionobject/1/', {
  results: [],
  total_count: 0,
});
overrideAjax('/context/view.json?name=CollectionObject', {
  name: 'CollectionObject',
  class: 'edu.ku.brc.specify.datamodel.CollectionObject',
  altviews: {
    edit: { name: 'edit', viewdef: 'object', mode: 'edit', default: 'true' },
    view: { name: 'view', viewdef: 'object', mode: 'view' },
  },
  viewdefs: {
    object: `<viewdef name="object" type="form" class="edu.ku.brc.specify.datamodel.CollectionObject">
      <columnDef>p,p</columnDef>
      <rowDef>p</rowDef>
      <rows><row>
        <cell type="label" labelfor="catalogNumber" />
        <cell type="field" id="catalogNumber" uitype="text" name="catalogNumber" />
      </row></rows>
    </viewdef>`,
  },
});

async function openBulkDelete(): Promise<UserEvent> {
  const { user } = mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <SetUnloadProtectsContext.Provider value={jest.fn()}>
          <QueryBulkDelete
            queryResource={new tables.SpQuery.Resource()}
            recordIds={(): readonly number[] => [1]}
            table={tables.CollectionObject}
            totalCount={1}
            onDeleted={jest.fn()}
          />
        </SetUnloadProtectsContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );

  await user.click(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  );
  return user;
}

test.each(['Cancel', 'Escape'])(
  'clears the bulk delete confirmation count after %s',
  async (dismiss) => {
    const user = await openBulkDelete();
    const deleteButton = screen.getByRole('button', {
      name: commonText.delete(),
    });
    const prompt = { name: formsText.bulkDeleteFinalConfirmation() };
    const confirmButton = {
      name: formsText.bulkDeleteFinalConfirmationOption({ count: 1 }),
    };

    await user.click(deleteButton);
    const warning = within(screen.getByRole('dialog', prompt));
    await user.type(warning.getByRole('textbox'), '1');
    expect(warning.getByRole('button', confirmButton)).toBeEnabled();

    if (dismiss === 'Cancel')
      await user.click(
        warning.getByRole('button', { name: commonText.cancel() })
      );
    else await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', prompt)).not.toBeInTheDocument();

    await user.click(deleteButton);
    const reopened = within(screen.getByRole('dialog', prompt));
    expect(reopened.getByRole('textbox')).toHaveValue('');
    expect(reopened.getByRole('button', confirmButton)).toBeDisabled();
  }
);

// [QueryBuilder] Preview records without editing or deleting them
test('keeps the bulk delete preview read-only for users with edit access', async () => {
  const user = await openBulkDelete();
  await user.click(
    screen.getByRole('button', { name: resourcesText.preview() })
  );
  const preview = within(
    await screen.findByRole('dialog', { name: queryText.queryResults() })
  );
  const catalogNumber = await preview.findByRole('textbox', {
    name: tables.CollectionObject.strictGetField('catalogNumber').label,
  });
  expect(catalogNumber).toHaveValue('000000123');
  expect(catalogNumber).toHaveAttribute('readonly');
  expect(
    preview.queryByRole('button', { name: commonText.delete() })
  ).not.toBeInTheDocument();
  expect(
    preview.queryByRole('button', { name: commonText.save() })
  ).not.toBeInTheDocument();
  await user.click(preview.getByRole('button', { name: commonText.close() }));
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeEnabled();
});
