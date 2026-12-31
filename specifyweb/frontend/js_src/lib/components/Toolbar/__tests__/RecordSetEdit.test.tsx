import { act, screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { queryText } from '../../../localization/query';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import * as pingModule from '../../../utils/ajax/ping';
import { LoadingContext, ReadOnlyContext } from '../../Core/Contexts';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { schema } from '../../DataModel/schema';
import { tables } from '../../DataModel/tables';
import type { RecordSet } from '../../DataModel/types';
import * as resourceViews from '../../Forms/ResourceView';
import { userInformation } from '../../InitialContext/userInformation';
import * as permissions from '../../Permissions/helpers';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { EditRecordSet } from '../RecordSetEdit';

requireContext();

const check = jest.fn();
const enqueue = jest.fn();
const status = jest.fn();
const loading = jest.fn();
const checked = {
  count: 2,
  blocked: false,
  tables: [],
  target_digest: 'checked',
};
overrideAjax('/bulk_copy/bulk_delete/blockers/CollectionObject/', check, {
  method: 'POST',
  body: { record_set_id: 17 },
});
overrideAjax('/bulk_copy/bulk_delete/CollectionObject/', enqueue, {
  method: 'POST',
  body: { record_set_id: 17, target_digest: 'checked' },
});
overrideAjax('/bulk_copy/bulk_delete/status/job/', status);
overrideAjax('/bulk_copy/bulk_delete/status/denied/', '', {
  responseCode: Http.FORBIDDEN,
});
overrideAjax('/bulk_copy/bulk_delete/status/expired/', '', {
  responseCode: Http.NOT_FOUND,
});
overrideAjax('/api/specify/recordsetitem/?recordset=17&recordid=42&limit=1', {
  meta: { total_count: 1 },
  objects: [],
});
overrideAjax('/api/specify/recordsetitem/?recordset=17&recordid=43&limit=1', {
  meta: { total_count: 0 },
  objects: [],
});
overrideAjax('/api/specify/collectionobject/43/', { id: 43 });
overrideAjax('/api/specify/agent/42/', { id: 42 });
overrideAjax('/api/specify/preparation/51/', '', {
  responseCode: Http.NOT_FOUND,
});
overrideAjax('/api/specify/preparation/52/', { id: 52 });
overrideAjax('/api/specify/collectionobject/44/', '', {
  responseCode: Http.NOT_FOUND,
});
overrideAjax('/api/specify/recordsetitem/?recordset=17&recordid=44&limit=1', {
  meta: { total_count: 0 },
  objects: [],
});

beforeEach(() => {
  check.mockReturnValue(checked);
  enqueue.mockReturnValue({ task_id: 'job' });
  jest
    .spyOn(resourceViews, 'ResourceView')
    .mockImplementation(({ extraButtons, onClose, onDeleted }) => (
      <>
        {extraButtons}
        <button type="button" onClick={onDeleted}>
          Delete Record Set
        </button>
        <button type="button" onClick={(): void => onClose?.()}>
          {commonText.close()}
        </button>
      </>
    ));
});

afterEach(() => {
  loading.mockReset();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

type EditorFixture = {
  readonly user: ReturnType<typeof mount>['user'];
  readonly recordSet: SpecifyResource<RecordSet>;
  readonly onClose: jest.Mock;
  readonly onDeleted: jest.Mock;
  readonly onLeaveRecord: jest.Mock;
};

const toolbarPath = '/specify/overlay/record-sets/';
const preparationPath = '/specify/view/preparation/51/';
const cascadePaths = [preparationPath, '/specify/view/collectionobject/44/'];

function mockEditorPermissions(condition: string): void {
  jest
    .spyOn(permissions, 'hasPermission')
    .mockImplementation(
      (resource, action) =>
        resource === '/record/bulk_delete' &&
        action === 'delete' &&
        condition !== 'missing bulk delete'
    );
  jest
    .spyOn(permissions, 'hasToolPermission')
    .mockImplementation(
      (tool, action) =>
        tool === 'recordSets' && condition !== `missing set ${action}`
    );
  jest
    .spyOn(permissions, 'hasTablePermission')
    .mockImplementation(
      (name, action) =>
        name !== 'CollectionObject' || condition !== `missing record ${action}`
    );
}

function renderEditor(condition = '', background?: string): EditorFixture {
  mockEditorPermissions(condition);
  const owner =
    condition === 'another owner' ? userInformation.id + 1 : userInformation.id;
  const recordSet = new tables.RecordSet.Resource(
    condition === 'new'
      ? {}
      : {
          id: 17,
          type: 0,
          name: 'Specimens',
          collectionMemberId: schema.domainLevelIds.collection,
          dbTableId: tables.CollectionObject.tableId,
          specifyUser: `/api/specify/specifyuser/${owner}/`,
        }
  );
  const onClose = jest.fn();
  const onDeleted = jest.fn();
  const onLeaveRecord = jest.fn();
  function Editor(): JSX.Element {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    if (pathname !== toolbarPath) return <div>{pathname}</div>;
    return (
      <EditRecordSet
        recordSet={recordSet}
        onClose={
          background === undefined ? onClose : (): void => navigate(background)
        }
        onDeleted={onDeleted}
        onLeaveRecord={background === undefined ? onLeaveRecord : undefined}
      />
    );
  }
  const { user } = mount(
    <MemoryRouter
      initialEntries={[
        {
          pathname: toolbarPath,
          state:
            background === undefined
              ? undefined
              : {
                  type: 'BackgroundLocation',
                  location: { pathname: background },
                },
        },
      ]}
    >
      <UnloadProtectsContext.Provider
        value={
          condition === 'unsaved record'
            ? [formsText.unsavedFormUnloadProtect()]
            : []
        }
      >
        <LoadingContext.Provider value={loading}>
          <ReadOnlyContext.Provider value={condition === 'read-only'}>
            <Editor />
          </ReadOnlyContext.Provider>
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );
  return { user, recordSet, onClose, onDeleted, onLeaveRecord };
}

// [Toolbar] Allow bulk deletion only on editable saved sets and permitted records
test.each([
  'new',
  'read-only',
  'another owner',
  'missing bulk delete',
  'missing set read',
  'missing set update',
  'missing record read',
  'missing record delete',
])('hides Record Set bulk deletion (%s)', (condition) => {
  renderEditor(condition);
  expect(
    screen.queryByRole('button', { name: queryText.bulkDelete() })
  ).not.toBeInTheDocument();
  expect(check).not.toHaveBeenCalled();
});

// [Toolbar] Protect unsaved edits when a successful deletion would close the editor
test('disables Bulk Delete after an unsaved rename', () => {
  const { recordSet } = renderEditor();
  const button = screen.getByRole('button', { name: queryText.bulkDelete() });
  expect(button).toBeEnabled();
  act(() => {
    recordSet.set('name', 'Renamed');
  });
  expect(button).toBeDisabled();
});

// [Toolbar] A member may have unsaved edits beneath the Record Set dialog
test('protects unsaved edits to an open member', () => {
  renderEditor('unsaved record');
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeDisabled();
  expect(check).not.toHaveBeenCalled();
});

async function openWarning(background?: string): Promise<EditorFixture> {
  const { user, ...editor } = renderEditor('', background);
  expect(
    screen.queryByRole('button', { name: queryText.query() })
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  );
  expect(check).toHaveBeenCalledTimes(1);
  return { user, ...editor };
}

// [Toolbar] An empty set cannot start a job
test('prevents deletion of an empty Record Set', async () => {
  check.mockReturnValue({ ...checked, count: 0 });
  await openWarning();
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeDisabled();
  expect(enqueue).not.toHaveBeenCalled();
});

// [Toolbar] Closing a blocker warning leaves the Record Set editor open.
test('shows blocking tables on demand for a protected Record Set', async () => {
  check.mockReturnValue({ ...checked, blocked: true, tables: ['Project'] });
  const { user, onClose } = await openWarning();
  const dialog = within(
    screen.getByRole('dialog', { name: formsText.deleteBlocked() })
  );
  await user.click(dialog.getByText('Blocking tables (1)'));
  expect(dialog.getByRole('listitem')).toHaveTextContent(tables.Project.label);
  expect(dialog.getByRole('list')).toBeVisible();
  expect(check).toHaveBeenCalledTimes(1);
  expect(
    dialog.queryByRole('button', { name: commonText.delete() })
  ).not.toBeInTheDocument();
  await user.click(dialog.getByRole('button', { name: commonText.close() }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  expect(enqueue).not.toHaveBeenCalled();
});

// [Toolbar] Identify the only member of a saved set
test('uses singular wording for one Record Set member', async () => {
  check.mockReturnValue({ ...checked, count: 1 });
  await openWarning();
  expect(screen.getByRole('dialog')).toHaveAccessibleName(
    'Permanently delete the only Collection Object record in the Record Set “Specimens”?'
  );
});

// [Toolbar] Warn about the member records while preserving the named set
test('shows related records and leaves the editor open after Cancel', async () => {
  check.mockReturnValue({ ...checked, related: { Preparation: 1 } });
  const { user, onClose } = await openWarning();
  const warning = screen.getByRole('dialog');
  expect(warning).toHaveAccessibleName(/all 2 Collection Object records/iu);
  expect(warning).toHaveTextContent('Specimens');
  expect(warning).toHaveTextContent(formsText.bulkDeleteKeepSet());
  expect(within(warning).getByRole('listitem')).toHaveTextContent(
    '1 Preparation record'
  );
  await user.click(screen.getByRole('button', { name: commonText.cancel() }));
  expect(enqueue).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

async function enterCount(
  background?: string
): Promise<EditorFixture & { readonly confirm: HTMLElement }> {
  const editor = await openWarning(background);
  await editor.user.click(
    screen.getByRole('button', { name: commonText.delete() })
  );
  const final = within(
    screen.getByRole('dialog', {
      name: formsText.bulkDeleteFinalConfirmation(),
    })
  );
  expect(final.getByText(/Specimens/u)).toBeVisible();
  const confirm = final.getByRole('button', {
    name: formsText.bulkDeleteFinalConfirmationOption({ count: 2 }),
  });
  expect(confirm).toBeDisabled();
  await editor.user.type(
    final.getByRole('textbox', {
      name: formsText.bulkDeleteRecordSetConfirm({
        count: 2,
        recordSetName: 'Specimens',
      }),
    }),
    '2'
  );
  return { ...editor, confirm };
}

// [Toolbar] A membership change invalidates both confirmations
test('requires a fresh check if the set changed before submission', async () => {
  const { user, confirm, onClose } = await enterCount();
  jest.spyOn(ajaxModule, 'ajax').mockResolvedValueOnce({
    data: {},
    response: new Response('', { status: Http.CONFLICT }),
    status: Http.CONFLICT,
  });
  await user.click(confirm);
  expect(screen.getByRole('status')).toHaveTextContent(
    formsText.bulkDeleteRecordSetChanged()
  );
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeDisabled();
  expect(status).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

// [Toolbar] Wait for the worker before leaving the active Record Set
test('shows progress and prevents another bulk delete during a job', async () => {
  status.mockReturnValue({
    taskstatus: 'PROGRESS',
    taskprogress: { current: 1, total: 2 },
  });
  const { user, confirm, onClose, onLeaveRecord } = await enterCount();
  await user.click(confirm);
  const progress = screen.getByRole('progressbar');
  expect(progress).toHaveAttribute('value', '1');
  expect(progress).toHaveAttribute('max', '2');
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeDisabled();
  expect(onClose).not.toHaveBeenCalled();
  expect(onLeaveRecord).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: commonText.close() }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onLeaveRecord).toHaveBeenCalledTimes(1);
});

// [Toolbar] Submit the checked set without Query Builder access or a partial list of IDs
test.each(['SUCCESS', 'FAILURE'])(
  'keeps the Record Set itself after job %s',
  async (taskstatus) => {
    status.mockReturnValue({ taskstatus });
    const { user, confirm, onClose, onDeleted, onLeaveRecord } =
      await enterCount();
    await user.click(confirm);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(taskstatus === 'SUCCESS' ? 1 : 0);
    expect(onLeaveRecord).toHaveBeenCalledTimes(
      taskstatus === 'SUCCESS' ? 1 : 0
    );
    expect(onDeleted).not.toHaveBeenCalled();
  }
);

// [Toolbar] Closing the overlay must not restore a deleted Record Set member.
test.each(['SUCCESS', 'PROGRESS'])(
  'leaves the open member after toolbar deletion with status %s',
  async (taskstatus) => {
    status.mockReturnValue({ taskstatus });
    const { user, confirm } = await enterCount(
      '/specify/view/collectionobject/42/'
    );
    await user.click(confirm);
    if (taskstatus === 'PROGRESS')
      await user.click(
        screen.getByRole('button', { name: commonText.close() })
      );
    expect(screen.getByText('/specify/')).toBeInTheDocument();
  }
);

// [Toolbar] A cascade can remove a record outside the set, even on another table.
test.each(cascadePaths)(
  'leaves a form deleted indirectly by the Record Set job (%s)',
  async (path) => {
    status.mockReturnValue({ taskstatus: 'SUCCESS' });
    const { user, confirm } = await enterCount(path);
    await user.click(confirm);
    expect(await screen.findByText('/specify/')).toBeInTheDocument();
  }
);

// [Toolbar] Closing stops polling before we know which records survived.
test.each(cascadePaths)(
  'leaves a possible cascade target when closing during deletion (%s)',
  async (path) => {
    status.mockReturnValue({ taskstatus: 'PROGRESS' });
    const { user, confirm } = await enterCount(path);
    await user.click(confirm);
    expect(screen.getByRole('status')).toBeVisible();
    await user.click(screen.getByRole('button', { name: commonText.close() }));
    expect(screen.getByText('/specify/')).toBeInTheDocument();
  }
);

// [Toolbar] Losing access to the job does not stop the worker.
test.each(['denied', 'expired'])(
  'leaves a possible cascade target when job status is %s',
  async (taskId) => {
    enqueue.mockReturnValueOnce({ task_id: taskId });
    const { user, confirm } = await enterCount(preparationPath);
    await user.click(confirm);
    expect(screen.getByRole('alert')).toHaveTextContent(
      formsText.bulkDeleteStatusUnknown()
    );
    await user.click(screen.getByRole('button', { name: commonText.close() }));
    expect(screen.getByText('/specify/')).toBeInTheDocument();
  }
);

// [Toolbar] Deleting the set can also close the editor after the job status expires.
test('avoids the unverified form when deleting the Record Set', async () => {
  enqueue.mockReturnValueOnce({ task_id: 'expired' });
  const { user, confirm } = await enterCount(preparationPath);
  await user.click(confirm);
  expect(screen.getByRole('alert')).toHaveTextContent(
    formsText.bulkDeleteStatusUnknown()
  );
  await user.click(screen.getByRole('button', { name: 'Delete Record Set' }));
  expect(screen.getByText('/specify/')).toBeInTheDocument();
});

// [Toolbar] Deleting just the set leaves the open member intact.
test('returns to the open member after deleting only the Record Set', async () => {
  const path = '/specify/view/collectionobject/42/';
  const { user } = renderEditor('', path);
  await user.click(screen.getByRole('button', { name: 'Delete Record Set' }));
  expect(screen.getByText(path)).toBeInTheDocument();
});

// [Toolbar] The slider already navigates away when the set itself is deleted.
test('leaves the Record Set slider only once after a lost job status', async () => {
  enqueue.mockReturnValueOnce({ task_id: 'denied' });
  const { user, confirm, onClose, onDeleted, onLeaveRecord } =
    await enterCount();
  await user.click(confirm);
  await user.click(screen.getByRole('button', { name: 'Delete Record Set' }));
  expect(onDeleted).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onLeaveRecord).not.toHaveBeenCalled();
});

// [Toolbar] The running job cannot delete a new record.
test('returns to a new form when closing during deletion', async () => {
  const path = '/specify/view/collectionobject/new/';
  status.mockReturnValue({ taskstatus: 'PROGRESS' });
  const { user, confirm } = await enterCount(path);
  await user.click(confirm);
  expect(screen.getByRole('status')).toBeVisible();
  await user.click(screen.getByRole('button', { name: commonText.close() }));
  expect(screen.getByText(path)).toBeInTheDocument();
});

test('waits for the background form check before closing the editor', async () => {
  status.mockReturnValue({ taskstatus: 'SUCCESS' });
  const { user, confirm } = await enterCount(preparationPath);
  let finish!: (status: number) => void;
  const result = new Promise<number>((resolve) => {
    finish = resolve;
  });
  const ping = jest.spyOn(pingModule, 'ping').mockReturnValueOnce(result);
  await user.click(confirm);
  expect(ping).toHaveBeenCalledWith(
    '/api/specify/preparation/51/',
    expect.objectContaining({ waitForPendingGet: true, cache: 'no-store' })
  );
  const close = screen.getByRole('button', { name: commonText.close() });
  await user.click(close);
  expect(close).toBeInTheDocument();
  await act(async () => {
    finish(Http.NOT_FOUND);
    await result;
  });
  expect(screen.getByText('/specify/')).toBeInTheDocument();
});

// [Toolbar] Close must still work if the record check stays offline.
test.each(cascadePaths)(
  'leaves the unverified form on Close when the record check fails (%s)',
  async (path) => {
    status.mockReturnValue({ taskstatus: 'SUCCESS' });
    const { user, confirm } = await enterCount(path);
    const error = new Error('Record check unavailable');
    const onError = jest.fn();
    loading.mockImplementation((promise: Readonly<Promise<unknown>>) => {
      void promise.catch(onError);
    });
    const ping = jest.spyOn(pingModule, 'ping').mockRejectedValue(error);

    await user.click(confirm);
    expect(onError).toHaveBeenCalledWith(error);
    expect(
      screen.getByRole('button', { name: queryText.bulkDelete() })
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: commonText.close() }));
    expect(screen.getByText('/specify/')).toBeInTheDocument();
    expect(ping).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledTimes(1);
  }
);

// [Toolbar] The same ID on another table or a nonmember remains safe to view.
test.each([
  '/specify/view/collectionobject/43/',
  '/specify/view/agent/42/',
  '/specify/view/preparation/52/',
  '/specify/view/collectionobject/new/',
  '/specify/view/collectionobject/42baba00-1234-1234-1234-123456789abc/',
])('restores the unrelated form %s after toolbar deletion', async (path) => {
  status.mockReturnValue({ taskstatus: 'SUCCESS' });
  const { user, confirm } = await enterCount(path);
  await user.click(confirm);
  expect(await screen.findByText(path)).toBeInTheDocument();
});

// [Toolbar] A failed deletion leaves the member and its related records intact.
test.each(['/specify/view/collectionobject/42/', ...cascadePaths])(
  'returns to the open form after a failed toolbar deletion (%s)',
  async (path) => {
    status.mockReturnValue({ taskstatus: 'FAILURE' });
    const { user, confirm } = await enterCount(path);
    await user.click(confirm);
    await user.click(screen.getByRole('button', { name: commonText.close() }));
    expect(screen.getByText(path)).toBeInTheDocument();
  }
);
