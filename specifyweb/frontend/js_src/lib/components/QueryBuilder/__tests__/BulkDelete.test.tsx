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
import * as ajaxModule from '../../../utils/ajax';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import { makeDataViewQuery } from '../../DataViews/queries';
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
const checkBlockers = jest.fn();
overrideAjax(
  '/bulk_copy/bulk_delete/blockers/CollectionObject/',
  checkBlockers,
  {
    method: 'POST',
  }
);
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

async function openBulkDelete(
  selectedIds: readonly number[] = [1],
  check = {
    count: selectedIds.length || 3,
    blocked: false,
    tables: [] as readonly string[],
  },
  rowCount = check.count
): Promise<UserEvent> {
  checkBlockers.mockReturnValue({
    ...check,
    row_count: rowCount,
    target_digest: 'checked',
  });
  const { user } = mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <SetUnloadProtectsContext.Provider value={jest.fn()}>
          <QueryBulkDelete
            executedQuery={serializeResource(
              makeDataViewQuery('CollectionObject', { fields: [] })
            )}
            recordIds={selectedIds}
            table={tables.CollectionObject}
            totalCount={3}
            onQueued={jest.fn()}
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

// [QueryBuilder] A single protected record blocks the whole batch
test.each([
  { ids: [1, 2], count: 2 },
  { ids: [], count: 3 },
])(
  'shows the blocking table before deleting $count records',
  async ({ ids, count }) => {
    const user = await openBulkDelete(ids, {
      count,
      blocked: true,
      tables: ['Project'],
    });
    const dialog = within(
      screen.getByRole('dialog', { name: formsText.deleteBlocked() })
    );
    expect(dialog.getByRole('listitem')).toHaveTextContent(
      tables.Project.label
    );
    const button = dialog.getByRole('button', { name: commonText.delete() });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(
      screen.queryByRole('dialog', {
        name: formsText.bulkDeleteFinalConfirmation(),
      })
    ).not.toBeInTheDocument();
  }
);

// [QueryBuilder] A restricted blocker is still a blocker
test('prevents deletion when the blocking table cannot be shown', async () => {
  await openBulkDelete([1], { count: 1, blocked: true, tables: [] });
  expect(
    screen.getByRole('dialog', { name: formsText.deleteBlocked() })
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeDisabled();
});

// [QueryBuilder] Check the warning against the current number of targets
test('requires a rerun when the blocker check finds a different count', async () => {
  await openBulkDelete([], { count: 4, blocked: false, tables: [] });
  expect(screen.getByRole('status')).toHaveTextContent(
    queryText.rerunBeforeBulkDelete()
  );
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeDisabled();
});

// [QueryBuilder] Joined rows can refer to the same record
test('confirms two distinct records in three matching rows', async () => {
  const user = await openBulkDelete(
    [],
    { count: 2, blocked: false, tables: [] },
    3
  );
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    formsText.bulkDeleteConfirmation({
      count: 2,
      tableName: tables.CollectionObject.label,
    })
  );
  await user.click(screen.getByRole('button', { name: commonText.delete() }));
  const dialog = within(
    screen.getByRole('dialog', {
      name: formsText.bulkDeleteFinalConfirmation(),
    })
  );
  await user.type(dialog.getByRole('textbox'), '2');
  expect(
    dialog.getByRole('button', {
      name: formsText.bulkDeleteFinalConfirmationOption({ count: 2 }),
    })
  ).toBeEnabled();
});

// [QueryBuilder] Only a completed blocker check can enable Delete
test.each(['pending', 'failed'])(
  'keeps Delete disabled when the blocker check is %s',
  async (state) => {
    const ajax = jest.spyOn(ajaxModule, 'ajax');
    if (state === 'pending')
      ajax.mockReturnValueOnce(new Promise<never>(() => undefined));
    else ajax.mockRejectedValueOnce(new Error('Blocker check unavailable'));
    try {
      await openBulkDelete();
      expect(screen.getByRole('status')).toHaveTextContent(
        state === 'pending'
          ? commonText.loading()
          : formsText.bulkDeleteCheckFailed()
      );
      expect(
        screen.getByRole('button', { name: commonText.delete() })
      ).toBeDisabled();
    } finally {
      ajax.mockRestore();
    }
  }
);

// [QueryBuilder] Match both bulk delete confirmations to the selected count
test.each([
  { ids: [1], noun: 'record' },
  { ids: [1, 2], noun: 'records' },
])(
  'uses "$noun" in both bulk delete confirmations for $ids',
  async ({ ids, noun }) => {
    const user = await openBulkDelete(ids);
    expect(screen.getByRole('dialog')).toHaveAccessibleName(
      `Are you sure you want to permanently delete ${ids.length} Collection Object ${noun} from the database?`
    );

    await user.click(screen.getByRole('button', { name: commonText.delete() }));
    expect(
      screen.getByRole('button', {
        name: `I want to delete ${ids.length} ${noun}`,
      })
    ).toBeInTheDocument();
  }
);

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
