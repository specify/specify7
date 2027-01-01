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
import { LoadingContext } from '../../Core/Contexts';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import { makeDataViewQuery } from '../../DataViews/queries';
import {
  SetUnloadProtectsContext,
  UnloadProtectsContext,
} from '../../Router/UnloadProtect';
import type { BlockerCheck } from '../BulkDelete';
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
  check: BlockerCheck = {
    count: selectedIds.length || 3,
    blocked: false,
    tables: [],
  },
  rowCount = check.count,
  strictMode = false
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
          <LoadingContext.Provider value={jest.fn()}>
            <QueryBulkDelete
              executedQuery={serializeResource(
                makeDataViewQuery('CollectionObject', { fields: [] })
              )}
              recordIds={selectedIds}
              table={tables.CollectionObject}
              totalCount={3}
              targetDigest="checked"
              onQueued={jest.fn()}
            />
          </LoadingContext.Provider>
        </SetUnloadProtectsContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>,
    { wrapper: strictMode ? React.StrictMode : React.Fragment }
  );

  await user.click(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  );
  return user;
}

// [QueryBuilder] Strict Mode repeats effects when the dialog opens
test('checks blockers once per opening and refreshes them on reopen', async () => {
  const originalWarn = console.warn.bind(console);
  const warn = jest
    .spyOn(console, 'warn')
    .mockImplementation((message, ...args) => {
      if (
        message !==
        "React-Modal: Cannot register modal instance that's already open"
      )
        originalWarn(message, ...args);
    });
  try {
    const user = await openBulkDelete([], undefined, 3, true);
    expect(checkBlockers).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: commonText.delete() })
    ).toBeEnabled();
    await user.click(screen.getByRole('button', { name: commonText.cancel() }));

    checkBlockers.mockReturnValue({
      count: 3,
      blocked: true,
      tables: ['Project'],
    });
    await user.click(
      screen.getByRole('button', { name: queryText.bulkDelete() })
    );
    expect(checkBlockers).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('dialog')).toHaveAccessibleName(
      formsText.deleteBlocked()
    );
  } finally {
    warn.mockRestore();
  }
});

// [QueryBuilder] A single protected record blocks the whole batch
test.each([
  { ids: [1], count: 1 },
  { ids: [1, 2], count: 2 },
  { ids: [], count: 3 },
])(
  'keeps blocking tables collapsed for a batch of $count records',
  async ({ ids, count }) => {
    const user = await openBulkDelete(ids, {
      count,
      blocked: true,
      tables: ['Project', 'CollectionObject'],
      related: { OtherIdentifier: 2 },
    });
    const dialog = within(
      screen.getByRole('dialog', { name: formsText.deleteBlocked() })
    );
    expect(dialog.getByRole('status')).toHaveTextContent(
      formsText.bulkDeleteBlocked()
    );
    const summary = dialog.getByText('Blocking tables (2)');
    expect(dialog.getByRole('list')).not.toBeVisible();
    await user.click(summary);
    const rows = dialog.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(tables.CollectionObject.label);
    expect(rows[1]).toHaveTextContent(tables.Project.label);
    expect(rows[1]).toBeVisible();
    await user.click(summary);
    expect(rows[1]).not.toBeVisible();
    expect(
      dialog.queryByText(formsText.bulkDeleteRelatedChanges())
    ).not.toBeInTheDocument();
    expect(
      dialog.queryByRole('button', { name: commonText.delete() })
    ).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: commonText.close() }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }
);

// [QueryBuilder] Even an empty list of related records can change
test('explains in both dialogs when a change will stop deletion', async () => {
  const user = await openBulkDelete();
  const warning =
    /if the list of related records changes before deletion, no records will be deleted/iu;
  const first = within(screen.getByRole('dialog'));
  expect(first.getByText(warning)).toBeVisible();
  expect(first.queryByRole('list')).not.toBeInTheDocument();
  await user.click(first.getByRole('button', { name: commonText.delete() }));
  const final = within(
    screen.getByRole('dialog', {
      name: formsText.bulkDeleteFinalConfirmation(),
    })
  );
  expect(final.getByText(warning)).toBeVisible();
  expect(final.queryByRole('list')).not.toBeInTheDocument();
});

// [QueryBuilder] The typed count is always the number of primary records
test.each([
  { ids: [1], count: 1 },
  { ids: [], count: 3 },
])(
  'shows related records in both warnings for a primary count of $count',
  async ({ ids, count }) => {
    const user = await openBulkDelete(ids, {
      count,
      blocked: false,
      tables: [],
      related: { CollectionObjectAttribute: 1, OtherIdentifier: 2 },
      related_digest: 'previewed',
    });
    const first = within(screen.getByRole('dialog'));
    const expected = [
      `1 ${tables.CollectionObjectAttribute.label} record`,
      `2 ${tables.OtherIdentifier.label} records`,
    ];
    expect(first.getByText(formsText.bulkDeleteRelatedChanges())).toBeVisible();
    expect(
      first.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(expected);
    await user.click(first.getByRole('button', { name: commonText.delete() }));
    const final = within(
      screen.getByRole('dialog', {
        name: formsText.bulkDeleteFinalConfirmation(),
      })
    );
    expect(
      final.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(expected);
    const confirm = final.getByRole('button', {
      name: /and related records/iu,
    });
    const input = final.getByRole('textbox', {
      name:
        ids.length === 0
          ? formsText.bulkDeleteQueryConfirmationDescription({ count })
          : formsText.bulkDeleteFinalConfirmationDescription({ count }),
    });
    await user.type(input, String(count + 3));
    expect(confirm).toBeDisabled();
    await user.clear(input);
    await user.type(input, String(count));
    expect(confirm).toBeEnabled();
    const submit = jest.spyOn(ajaxModule, 'ajax').mockResolvedValueOnce({
      data: { task_id: 'job' },
      response: new Response('', { status: 200 }),
      status: 200,
    });
    try {
      await user.click(confirm);
      expect(submit).toHaveBeenCalledWith(
        '/bulk_copy/bulk_delete/CollectionObject/',
        expect.objectContaining({
          body: expect.objectContaining({ ids, related_digest: 'previewed' }),
        })
      );
    } finally {
      submit.mockRestore();
    }
  }
);

// [QueryBuilder] Hidden records should still trigger a warning
test('warns about restricted related records without listing details', async () => {
  const user = await openBulkDelete([1], {
    count: 1,
    blocked: false,
    tables: [],
    has_hidden_related: true,
  });
  const first = within(screen.getByRole('dialog'));
  expect(first.getByText(/cannot view/u)).toBeVisible();
  expect(first.queryByRole('list')).not.toBeInTheDocument();
  await user.click(first.getByRole('button', { name: commonText.delete() }));
  const final = within(
    screen.getByRole('dialog', {
      name: formsText.bulkDeleteFinalConfirmation(),
    })
  );
  expect(final.getByText(/cannot view/u)).toBeVisible();
  expect(final.getByText(formsText.bulkDeleteRelatedChanges())).toBeVisible();
  expect(final.queryByRole('list')).not.toBeInTheDocument();
});

// [QueryBuilder] A restricted blocker is still a blocker
test('prevents deletion when the blocking table cannot be shown', async () => {
  await openBulkDelete([1], { count: 1, blocked: true, tables: [] });
  const dialog = within(
    screen.getByRole('dialog', { name: formsText.deleteBlocked() })
  );
  expect(dialog.getByRole('status')).toHaveTextContent(
    formsText.bulkDeleteBlocked()
  );
  expect(dialog.queryByText(/Blocking tables/u)).not.toBeInTheDocument();
  expect(
    dialog.queryByRole('button', { name: commonText.delete() })
  ).not.toBeInTheDocument();
});

// [QueryBuilder] Check the warning against the current number of targets
test('requires a rerun when the blocker check finds a different count', async () => {
  await openBulkDelete([], {
    count: 4,
    blocked: false,
    tables: [],
    related: { OtherIdentifier: 2 },
  });
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    queryText.bulkDelete()
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    queryText.rerunBeforeBulkDelete()
  );
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeDisabled();
});

// [QueryBuilder] Three matching rows can refer to fewer distinct records
test.each([
  { count: 1, target: 'the only Collection Object record' },
  { count: 2, target: 'all 2 Collection Object records' },
  { count: 3, target: 'all 3 Collection Object records' },
])(
  'warns before deleting $target matching the query',
  async ({ count, target }) => {
    const user = await openBulkDelete(
      [],
      { count, blocked: false, tables: [] },
      3
    );
    expect(screen.getByRole('dialog')).toHaveAccessibleName(
      `Permanently delete ${target} matching this query?`
    );
    await user.click(screen.getByRole('button', { name: commonText.delete() }));
    const dialog = within(
      screen.getByRole('dialog', {
        name: formsText.bulkDeleteFinalConfirmation(),
      })
    );
    expect(dialog.getByText(/matching this query/u)).toHaveTextContent(
      `Type ${count} to delete ${count === 1 ? 'the only record' : 'all records'} matching this query.`
    );
    await user.type(dialog.getByRole('textbox'), String(count));
    expect(
      dialog.getByRole('button', {
        name: formsText.bulkDeleteFinalConfirmationOption({ count }),
      })
    ).toBeEnabled();
  }
);

// [QueryBuilder] Only a completed blocker check can enable Delete
test.each(['pending', 'failed'])(
  'keeps Delete disabled when the blocker check is %s',
  async (state) => {
    const ajax = jest.spyOn(ajaxModule, 'ajax');
    if (state === 'pending')
      ajax.mockReturnValueOnce(new Promise<never>(() => undefined));
    else ajax.mockRejectedValueOnce(new Error('Blocker check unavailable'));
    try {
      await openBulkDelete([]);
      expect(screen.getByRole('dialog')).toHaveAccessibleName(
        queryText.bulkDelete()
      );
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
