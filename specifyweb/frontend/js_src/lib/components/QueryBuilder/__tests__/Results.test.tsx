import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import React from 'react';

import * as infiniteScroll from '../../../hooks/useInfiniteScroll';
import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { interactionsText } from '../../../localization/interactions';
import { queryText } from '../../../localization/query';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import { LoadingContext, ReadOnlyContext } from '../../Core/Contexts';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import {
  defaultDataViewQuery,
  makeDataViewQuery,
} from '../../DataViews/queries';
import * as recordSlider from '../../FormSliders/RecordSelectorFromIds';
import { userInformation } from '../../InitialContext/userInformation';
import * as permissions from '../../Permissions/helpers';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { QueryInputField } from '../FieldFilterSpec';
import type { QueryField } from '../helpers';
import { queryFieldsToFieldSpecs, unParseQueryFields } from '../helpers';
import type { QueryResultRow, QueryResultsProps } from '../Results';
import { QueryResults } from '../Results';
import { QueryResultsWrapper } from '../ResultsWrapper';
import type { QuerySelection } from '../selection';
import { allSelection, emptySelection } from '../selection';
import { QueryToMap } from '../ToMap';

requireContext();

jest.mock('../../Permissions/helpers', () => ({
  __esModule: true,
  ...jest.requireActual('../../Permissions/helpers'),
  hasPermission: () => true,
  hasTablePermission: () => true,
  hasToolPermission: () => false,
}));
jest.mock('../../Merging', () => ({ RecordMergingLink: () => null }));
jest.mock('../ToMap', () => ({ QueryToMap: jest.fn(() => null) }));

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function makeFields(names: readonly string[]): readonly QueryField[] {
  return names.map((name, id) => ({
    id,
    mappingPath: [name],
    sortType: undefined,
    isDisplay: true,
    filters: [{ type: 'any', startValue: '', isNot: false, isStrict: false }],
  }));
}

function lastNameFields(startValue: string): readonly QueryField[] {
  return [
    {
      id: 0,
      mappingPath: ['lastName'],
      sortType: undefined,
      isDisplay: true,
      filters: [{ type: 'equal', startValue, isNot: false, isStrict: false }],
    },
  ];
}

async function renderBulkDeleteResults(
  getStatus: () => Promise<number | string> = async () => 'SUCCESS',
  extraRows: readonly (readonly [number, string])[] = [],
  readOnly = false,
  recordSetId?: number
) {
  const deleteUrl = '/bulk_copy/bulk_delete/Agent/';
  const checkUrl = '/bulk_copy/bulk_delete/blockers/Agent/';
  const statusUrl = '/bulk_copy/bulk_delete/status/delete/';
  const getTargetDigest = jest.fn(() => 'checked');
  const getRows = jest.fn((filter: string | undefined) => [
    [filter === 'Smith' ? 11 : 12, filter],
    ...extraRows,
  ]);
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockImplementation(async (url, { body }) => {
      const state = url === statusUrl ? await getStatus() : undefined;
      const status = typeof state === 'number' ? state : Http.OK;
      const request = body as {
        readonly fields?: readonly { readonly startvalue: string }[];
        readonly includetargetdigest?: boolean;
      };
      const filter = request?.fields?.[0]?.startvalue;
      const rows = getRows(filter);
      return {
        data:
          url === checkUrl
            ? {
                blocked: false,
                tables: [],
                count: 1,
                row_count: 1,
                target_digest: getTargetDigest(),
              }
            : url === deleteUrl
              ? { task_id: 'delete' }
              : url === statusUrl
                ? { taskstatus: state }
                : {
                    count: rows.length,
                    results: rows,
                    target_digest:
                      request?.includetargetdigest === true
                        ? getTargetDigest()
                        : undefined,
                  },
        status,
        response: new Response('', { status }),
      };
    });
  // The saved filter can differ from both the last run and the current edit.
  const queryResource = makeDataViewQuery('Agent', {
    fields: unParseQueryFields('Agent', lastNameFields('Jones')),
  });
  const unloadProtects = [] as const;
  function ResultsForm({ run }: { readonly run: number }): JSX.Element {
    const [filter, setFilter] = React.useState('Smith');
    const selection = React.useState<QuerySelection>(emptySelection);
    return (
      <UnloadProtectsContext.Provider value={unloadProtects}>
        <LoadingContext.Provider value={jest.fn()}>
          <form>
            <QueryInputField
              currentValue={filter}
              fieldName="lastName"
              parser={{ type: 'text', required: true }}
              pickListItems={undefined}
              onChange={setFilter}
            />
            <QueryResultsWrapper
              createRecordSet={undefined}
              extraButtons={undefined}
              fields={lastNameFields(filter)}
              forceCollection={undefined}
              queryResource={queryResource}
              queryRunCount={run}
              recordSetId={recordSetId}
              selectedRows={[new Set<number>(), jest.fn()]}
              selection={selection}
              table={tables.Agent}
              onReRun={jest.fn()}
            />
          </form>
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    );
  }
  const { user, rerender } = mount(<ResultsForm run={1} />, {
    wrapper: ({ children }) => (
      <ReadOnlyContext.Provider value={readOnly}>
        {children}
      </ReadOnlyContext.Provider>
    ),
  });
  await screen.findByText('Smith');
  return {
    user,
    getRows,
    getTargetDigest,
    filter: screen.getByRole('textbox', { name: commonText.searchQuery() }),
    deleteRequests: () => ajax.mock.calls.filter(([url]) => url === deleteUrl),
    statusRequests: (): typeof ajax.mock.calls =>
      ajax.mock.calls.filter(([url]) => url === statusUrl),
    blockerChecks: () => ajax.mock.calls.filter(([url]) => url === checkUrl),
    rerun: () => rerender(<ResultsForm run={2} />),
  };
}

async function confirmBulkDelete(
  user: UserEvent,
  expectedHeader?: string
): Promise<void> {
  await user.click(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  );
  if (expectedHeader !== undefined)
    expect(screen.getByRole('dialog')).toHaveAccessibleName(expectedHeader);
  await user.click(screen.getByRole('button', { name: commonText.delete() }));
  const warning = within(
    screen.getByRole('dialog', {
      name: formsText.bulkDeleteFinalConfirmation(),
    })
  );
  await user.type(warning.getByRole('textbox'), '1');
  await user.click(
    warning.getByRole('button', {
      name: formsText.bulkDeleteFinalConfirmationOption({ count: 1 }),
    })
  );
}

// [QueryBuilder] Apply the same permissions to the whole query and selected rows
test.each([
  { bulk: false, table: true, read: true, readOnly: false, visible: false },
  { bulk: true, table: false, read: true, readOnly: false, visible: false },
  { bulk: true, table: true, read: false, readOnly: false, visible: false },
  { bulk: true, table: true, read: true, readOnly: true, visible: false },
  { bulk: true, table: true, read: true, readOnly: false, visible: true },
])(
  'checks bulk delete for a non-admin (bulk: $bulk, table: $table, read: $read, read-only: $readOnly)',
  async ({ bulk, table, read, readOnly, visible }) => {
    jest.replaceProperty(userInformation, 'isadmin', false);
    jest
      .spyOn(permissions, 'hasPermission')
      .mockImplementation(
        (resource, action) =>
          resource === '/record/bulk_delete' && action === 'delete' && bulk
      );
    jest
      .spyOn(permissions, 'hasTablePermission')
      .mockImplementation(
        (name, action) =>
          (action === 'read' && (name !== 'Agent' || read)) ||
          (name === 'Agent' && action === 'delete' && table)
      );
    const { user } = await renderBulkDeleteResults(undefined, [], readOnly);
    const checkButton = (): void => {
      const button = screen.queryByRole('button', {
        name: queryText.bulkDelete(),
      });
      expect(button !== null).toBe(visible);
    };
    checkButton();
    await user.click(screen.getByText('Smith'));
    expect(
      screen.getByRole('heading', { name: 'Results: (1/1)' })
    ).toBeVisible();
    checkButton();
  }
);

// [QueryBuilder] A filter edit takes effect when the input loses focus
test.each([false, true])(
  'blocks bulk delete after a filter edit without rerunning (row selected: %s)',
  async (selectRow) => {
    const { user, filter, deleteRequests } = await renderBulkDeleteResults();
    if (selectRow) await user.click(screen.getByText('Smith'));
    const button = screen.getByRole('button', { name: queryText.bulkDelete() });
    expect(button).toBeEnabled();
    await user.clear(filter);
    await user.type(filter, 'Brown');
    await user.click(button);
    expect(screen.getByText('Smith')).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', queryText.rerunBeforeBulkDelete());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteRequests()).toHaveLength(0);
  }
);

test.each([false, true])(
  'requires a rerun after saving in Browse in Forms (row selected: %s)',
  async (selectRow) => {
    const slider = jest
      .spyOn(recordSlider, 'RecordSelectorFromIds')
      .mockImplementation(() => null);
    const { user, rerun, blockerChecks, deleteRequests } =
      await renderBulkDeleteResults();
    if (selectRow) await user.click(screen.getByText('Smith'));
    const bulkDelete = () =>
      screen.getByRole('button', { name: queryText.bulkDelete() });
    const openForms = async () => {
      slider.mockClear();
      await user.click(
        screen.getByRole('button', { name: queryText.browseInForms() })
      );
      await waitFor(() => expect(slider).toHaveBeenCalled());
      return slider.mock.lastCall![0];
    };
    const first = await openForms();
    act(() => first.onClose());
    expect(bulkDelete()).toBeEnabled();

    const form = await openForms();
    act(() => {
      form.onSaved(new tables.Agent.Resource({ id: 11, lastName: 'Brown' }));
      form.onClose();
    });
    expect(bulkDelete()).toBeDisabled();
    expect(bulkDelete()).toHaveAttribute(
      'title',
      queryText.rerunBeforeBulkDelete()
    );
    await user.click(bulkDelete());
    expect(blockerChecks()).toHaveLength(0);
    expect(deleteRequests()).toHaveLength(0);
    await act(async () => rerun());
    await waitFor(() => expect(bulkDelete()).toBeEnabled());
  }
);

// [QueryBuilder] Invalid filter edits stay in the input until corrected
test('blocks bulk delete when the filter is invalid', async () => {
  const { user, filter, deleteRequests } = await renderBulkDeleteResults();
  const button = screen.getByRole('button', { name: queryText.bulkDelete() });
  await user.clear(filter);
  expect(filter).toBeInvalid();
  await user.click(button);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(deleteRequests()).toHaveLength(0);
  await user.type(filter, 'Smith');
  await user.click(button);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

// [QueryBuilder] Another user replaces a match without changing the row count
test('requires a rerun when the same query matches a different record before confirmation', async () => {
  const { user, getTargetDigest, deleteRequests, rerun, getRows } =
    await renderBulkDeleteResults();
  getTargetDigest.mockReturnValue('replacement');
  const replacementId = 12;
  getRows.mockReturnValue([[replacementId, 'Smith']]);
  await user.click(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    queryText.rerunBeforeBulkDelete()
  );
  expect(
    screen.getByRole('button', { name: commonText.delete() })
  ).toBeDisabled();
  expect(deleteRequests()).toHaveLength(0);

  await user.click(screen.getByRole('button', { name: commonText.cancel() }));
  rerun();
  await screen.findByRole('button', { name: queryText.bulkDelete() });
  await confirmBulkDelete(user);
  expect(deleteRequests()[0]?.[1].body).toMatchObject({
    target_digest: 'replacement',
  });
});

// [QueryBuilder] Rerun a filter that matches a different record with the same count
test('deletes using the rerun filter even when the saved query differs', async () => {
  const { user, filter, deleteRequests, blockerChecks, rerun } =
    await renderBulkDeleteResults();
  await user.clear(filter);
  await user.type(filter, 'Brown');
  await user.tab();
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeDisabled();
  rerun();
  await screen.findByText('Brown');
  await confirmBulkDelete(user);
  expect(deleteRequests()).toHaveLength(1);
  expect(blockerChecks()).toHaveLength(1);
  expect(deleteRequests()[0]?.[1].body).toEqual({
    ...(blockerChecks()[0]?.[1].body as object),
    target_digest: 'checked',
  });
  expect(deleteRequests()[0]?.[1]).toMatchObject({
    method: 'POST',
    body: {
      ids: [],
      query: {
        contexttableid: tables.Agent.tableId,
        fields: [{ startvalue: 'Brown', operstart: 1 }],
      },
    },
  });
});

// [QueryBuilder] Record Set filters require explicit IDs even for all matches
test('warns about all Record Set matches and submits only their IDs', async () => {
  const { user, deleteRequests, blockerChecks } = await renderBulkDeleteResults(
    undefined,
    [],
    false,
    7
  );
  await confirmBulkDelete(
    user,
    formsText.bulkDeleteOnlyMatch({ tableName: tables.Agent.label })
  );
  expect(blockerChecks()[0]?.[1].body).toEqual({ ids: [11] });
  expect(deleteRequests()[0]?.[1].body).toEqual({ ids: [11] });
});

// [QueryBuilder] Keep an explicit selection separate from a whole-query delete
test('submits only selected IDs when rows are selected', async () => {
  const { user, deleteRequests, blockerChecks } =
    await renderBulkDeleteResults();
  await user.click(screen.getByText('Smith'));
  await confirmBulkDelete(
    user,
    formsText.bulkDeleteConfirmation({
      count: 1,
      tableName: tables.Agent.label,
    })
  );
  expect(deleteRequests()).toHaveLength(1);
  expect(blockerChecks()).toHaveLength(1);
  expect(blockerChecks()[0]?.[1].body).toEqual({ ids: [11] });
  expect(deleteRequests()[0]?.[1].body).toEqual({ ids: [11] });
});

// [QueryBuilder] A queued delete can still roll back
test.each([false, true])(
  'keeps results and selection when a bulk delete fails (row selected: %s)',
  async (selected) => {
    const status = jest.fn().mockResolvedValue('FAILURE');
    const { user } = await renderBulkDeleteResults(status);
    if (selected) await user.click(screen.getByText('Smith'));
    await confirmBulkDelete(user);

    expect(status).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Smith')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: selected ? 'Results: (1/1)' : 'Results: (0/1)',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: queryText.bulkDelete() })
    ).toBeEnabled();
  }
);

function pendingDelete() {
  let finish!: (status: number | string) => void;
  let fail!: (error: Error) => void;
  const pending = new Promise<number | string>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  const status = jest
    .fn()
    .mockReturnValueOnce(pending)
    .mockResolvedValue('SUCCESS');
  const succeed = async (): Promise<void> => {
    await act(async () => {
      finish('SUCCESS');
      await pending;
    });
  };
  return { status, finish, fail, succeed };
}

// [QueryBuilder] A lost status response does not cancel the job
test.each(['PROGRESS', 'network error'])(
  'keeps rows and prevents another delete after %s',
  async (state) => {
    const { status, finish, fail } = pendingDelete();
    const { user } = await renderBulkDeleteResults(status);
    await confirmBulkDelete(user);
    jest.useFakeTimers();
    try {
      await act(async () => {
        if (state === 'PROGRESS') finish(state);
        else fail(new Error('Failed to fetch status'));
      });
      expect(screen.getByText('Smith')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: queryText.bulkDelete() })
      ).toBeDisabled();
      await act(async () => jest.advanceTimersToNextTimerAsync());
    } finally {
      jest.useRealTimers();
    }
    expect(status).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Smith')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Results: (0/0)' })
    ).toBeInTheDocument();
  }
);

// [QueryBuilder] A denied or expired status cannot confirm deletion
test.each([Http.FORBIDDEN, Http.NOT_FOUND])(
  'stops polling and requires a rerun when job status returns %s',
  async (code) => {
    const { status, finish } = pendingDelete();
    const { user, rerun, statusRequests } =
      await renderBulkDeleteResults(status);
    await user.click(screen.getByText('Smith'));
    await confirmBulkDelete(user);
    jest.useFakeTimers();
    await act(async () => {
      finish(code);
      await jest.runOnlyPendingTimersAsync();
    });
    const requests = statusRequests();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.[1].expectedErrors).toContain(code);
    const button = screen.getByRole('button', { name: queryText.bulkDelete() });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', queryText.rerunBeforeBulkDelete());
    expect(screen.getByText('Smith')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Results: (1/1)' })
    ).toBeVisible();
    await act(async () => {
      rerun();
      await jest.runOnlyPendingTimersAsync();
    });
    expect(
      screen.getByRole('button', { name: queryText.bulkDelete() })
    ).toBeEnabled();
  }
);

// [QueryBuilder] A new run must not be cleared by the old job
test('keeps the new results when an earlier bulk delete succeeds', async () => {
  const { status, finish } = pendingDelete();
  const { user, filter, rerun, getRows } =
    await renderBulkDeleteResults(status);
  await confirmBulkDelete(user);
  await user.clear(filter);
  await user.type(filter, 'Brown');
  await user.tab();
  rerun();
  await screen.findByText('Brown');
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeDisabled();
  getRows.mockClear();
  await act(async () => finish('SUCCESS'));
  expect(getRows).not.toHaveBeenCalledWith('Brown');
  expect(screen.getByText('Brown')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeEnabled();
});

// [QueryBuilder] The same filter can run again before the worker commits.
test.each([false, true])(
  'refreshes an overlapping rerun after a bulk delete (row selected: %s)',
  async (selectRow) => {
    const { status, succeed } = pendingDelete();
    const { user, rerun, getRows } = await renderBulkDeleteResults(status);
    if (selectRow) await user.click(screen.getByText('Smith'));
    await confirmBulkDelete(user);
    rerun();
    await screen.findByRole('button', { name: queryText.bulkDelete() });
    expect(await screen.findByText('Smith')).toBeVisible();

    getRows.mockReturnValue([]);
    await succeed();
    expect(
      screen.getByRole('heading', { name: 'Results: (0/0)' })
    ).toBeVisible();
    expect(screen.queryByText('Smith')).not.toBeInTheDocument();
  }
);

test('refreshes the executed filter and preserves a new selection and draft edit', async () => {
  const { status, finish } = pendingDelete();
  const { user, filter, rerun, getRows } =
    await renderBulkDeleteResults(status);
  await confirmBulkDelete(user);
  const ids = { smith: 11, taylor: 13, parker: 14 };
  getRows.mockReturnValue([
    [ids.smith, 'Smith'],
    [ids.taylor, 'Taylor'],
  ]);
  rerun();
  await user.click(await screen.findByText('Taylor'));
  await user.clear(filter);
  await user.type(filter, 'Jones');
  await user.tab();
  getRows.mockClear();
  getRows.mockReturnValue([
    [ids.taylor, 'Taylor'],
    [ids.parker, 'Parker'],
  ]);
  finish('SUCCESS');
  expect(await screen.findByText('Parker')).toBeVisible();
  expect(getRows).toHaveBeenCalledWith('Smith');
  expect(getRows).not.toHaveBeenCalledWith('Jones');
  expect(filter).toHaveValue('Jones');
  expect(screen.queryByText('Smith')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Results: (1/2)' })).toBeVisible();
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeDisabled();
});

test('clears a selection made while deleting the whole original query', async () => {
  const { status, succeed } = pendingDelete();
  const { user } = await renderBulkDeleteResults(status);
  await confirmBulkDelete(user);
  await user.click(screen.getByText('Smith'));
  const deselect = screen.getByRole('button', {
    name: interactionsText.deselectAll(),
  });
  expect(deselect).toBeEnabled();
  await succeed();
  expect(deselect).toBeDisabled();
  expect(screen.queryByText('Smith')).not.toBeInTheDocument();
});

// [QueryBuilder] Preserve another row selected while the job runs
test('removes only the submitted selection after a successful delete', async () => {
  const { status, finish } = pendingDelete();
  const { user, getRows } = await renderBulkDeleteResults(status, [
    [13, 'Taylor'],
  ]);
  await user.click(screen.getByText('Smith'));
  await confirmBulkDelete(user);
  await user.click(screen.getByText('Taylor'));
  getRows.mockReturnValue([[13, 'Taylor']]);
  await act(async () => finish('SUCCESS'));
  expect(screen.queryByText('Smith')).not.toBeInTheDocument();
  expect(screen.getByText('Taylor')).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Results: (1/1)' })
  ).toBeInTheDocument();
});

function mountResults(element: JSX.Element) {
  return mount(element, {
    wrapper: ({ children }) => (
      <UnloadProtectsContext.Provider value={[]}>
        <LoadingContext.Provider value={jest.fn()}>
          {children}
        </LoadingContext.Provider>
      </UnloadProtectsContext.Provider>
    ),
  });
}

function pendingResponse<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function pagedResults(getStatus?: () => Promise<number | string>) {
  jest.spyOn(infiniteScroll, 'useInfiniteScroll').mockReturnValue({
    isFetching: false,
    handleScroll: jest.fn(),
  });
  jest.spyOn(ajaxModule, 'ajax').mockImplementation(async (url) => ({
    data: {
      blocked: false,
      tables: [],
      count: 1,
      row_count: 6,
      target_digest: 'checked',
      task_id: 'delete',
      taskstatus:
        url === '/bulk_copy/bulk_delete/status/delete/' &&
        getStatus !== undefined
          ? await getStatus()
          : 'SUCCESS',
    },
    status: Http.OK,
    response: new Response('', { status: Http.OK }),
  }));
  const queryResource = makeDataViewQuery(
    'Agent',
    defaultDataViewQuery('Agent')
  );
  const fields = makeFields(['lastName']);
  const props: QueryResultsProps = {
    table: tables.Agent,
    queryResource,
    executedQuery: serializeResource(queryResource),
    fetchSize: 2,
    targetDigest: 'checked',
    totalCount: 6,
    fetchCount: jest.fn().mockResolvedValue(5),
    fetchResults: jest
      .fn()
      .mockResolvedValueOnce([
        [5, 'Fifth'],
        [6, 'Sixth'],
      ])
      .mockResolvedValueOnce([
        [3, 'Third'],
        [4, 'Fourth'],
      ]),
    fieldSpecs: queryFieldsToFieldSpecs('Agent', fields).map(
      ([, spec]) => spec
    ),
    displayedFields: fields,
    allFields: fields,
    initialData: [
      [1, 'First'],
      [2, 'Second'],
    ],
    selectedRows: [new Set<number>(), jest.fn()],
    selection: [{ mode: 'include', ids: new Set([1]) }, jest.fn()],
    onReRun: jest.fn(),
    createRecordSet: undefined,
    extraButtons: undefined,
  };
  return props;
}

test('a split form save invalidates the selection even after the page refreshes', async () => {
  const props = pagedResults();
  const { rerender } = mountResults(
    <QueryResults {...props} refreshToken={0} />
  );
  const bulkDelete = () =>
    screen.getByRole('button', { name: queryText.bulkDelete() });
  await screen.findByText('First');
  expect(bulkDelete()).toBeEnabled();
  rerender(<QueryResults {...props} refreshToken={1} />);
  await screen.findByText('Fifth');
  expect(bulkDelete()).toBeDisabled();
  expect(bulkDelete()).toHaveAttribute(
    'title',
    queryText.rerunBeforeBulkDelete()
  );
  await act(async () => {
    rerender(
      <QueryResults
        {...props}
        executedQuery={serializeResource(props.queryResource!)}
        refreshToken={1}
      />
    );
  });
  await waitFor(() => expect(bulkDelete()).toBeEnabled());
});

// [QueryBuilder] Browsing the last page leaves a gap in the query result cache
test.each(['single', 'bulk'])(
  'keeps unloaded rows fetchable after a %s deletion',
  async (mode) => {
    const props = pagedResults();
    const { user } = mountResults(
      <QueryResults
        {...props}
        renderSplitPane={({ onDelete, onFetchMore }) => (
          <>
            <button onClick={() => onDelete(1)}>Delete first</button>
            <button onClick={() => void onFetchMore?.(5)}>Load last</button>
            <button onClick={() => void onFetchMore?.()}>Load gap</button>
          </>
        )}
      />
    );
    await screen.findByText('First');
    await user.click(screen.getByRole('button', { name: 'Load last' }));
    expect(props.fetchResults).toHaveBeenCalledWith(4);
    if (mode === 'single')
      await user.click(screen.getByRole('button', { name: 'Delete first' }));
    else await confirmBulkDelete(user);
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText('Second')).toBeVisible();
    expect(screen.queryByText('Fifth')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load gap' }));
    expect(props.fetchResults).toHaveBeenLastCalledWith(1);
    expect(screen.getByText('Third')).toBeVisible();
    expect(screen.getByText('Sixth')).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Results: (0/5)' })
    ).toBeVisible();
  }
);

// [QueryBuilder] A joined record can also appear on a page still loading
test.each(['single', 'selected', 'whole query'])(
  'discards a page that arrives after a %s deletion',
  async (mode) => {
    const props = pagedResults();
    const page = pendingResponse<readonly QueryResultRow[]>();
    const fetchResults = jest.fn().mockReturnValue(page.promise);
    const onResults = jest.fn();
    const { user } = mountResults(
      <QueryResults
        {...props}
        fetchCount={async () => 0}
        fetchResults={fetchResults}
        initialData={[
          [1, 'First'],
          [1, 'Second'],
        ]}
        renderSplitPane={({ onDelete, onFetchMore }) => (
          <>
            <button onClick={() => void onFetchMore?.()}>Load more</button>
            <button onClick={() => onDelete(1)}>Delete first</button>
          </>
        )}
        selection={
          mode === 'whole query'
            ? [emptySelection(), jest.fn()]
            : props.selection
        }
        onResults={onResults}
      />
    );
    await screen.findByText('First');
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(fetchResults).toHaveBeenCalledWith(2);
    if (mode === 'single')
      await user.click(screen.getByRole('button', { name: 'Delete first' }));
    else await confirmBulkDelete(user);
    expect(onResults).toHaveBeenLastCalledWith([]);
    await act(async () =>
      page.resolve([
        [1, 'Third'],
        [1, 'Fourth'],
      ])
    );
    expect(onResults).toHaveBeenLastCalledWith([]);
    expect(
      screen.getByRole('heading', { name: 'Results: (0/0)' })
    ).toBeVisible();
  }
);

// [QueryBuilder] One record can occupy more rows than fit on the first page
test('recounts uncached matches after a selected deletion', async () => {
  const props = pagedResults();
  const fetchCount = jest.fn().mockResolvedValue(0);
  const { user } = mountResults(
    <QueryResults
      {...props}
      fetchCount={fetchCount}
      initialData={[
        [1, 'First'],
        [1, 'Second'],
      ]}
    />
  );
  await screen.findByText('First');
  await confirmBulkDelete(user);
  expect(fetchCount).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading', { name: 'Results: (0/0)' })).toBeVisible();
});

test('refetches surviving rows when a cascade removes more than the selected parent', async () => {
  const props = pagedResults();
  const fetchResults = jest.fn().mockResolvedValue([[3, 'Other']]);
  const { user } = mountResults(
    <QueryResults
      {...props}
      totalCount={3}
      fetchSize={3}
      initialData={[
        [1, 'Parent'],
        [2, 'Child'],
        [3, 'Other'],
      ]}
      fetchCount={async () => 1}
      fetchResults={fetchResults}
    />
  );
  await screen.findByText('Parent');
  await confirmBulkDelete(user);
  expect(fetchResults).toHaveBeenCalledWith(0);
  expect(screen.getByText('Other')).toBeVisible();
  expect(screen.queryByText('Child')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Results: (0/1)' })).toBeVisible();
});

// [QueryBuilder] A slow recount must not overwrite a newer query run
test('ignores a selected delete count that arrives after a rerun', async () => {
  const props = pagedResults();
  let resolve!: (count: number) => void;
  const count = new Promise<number>((done) => {
    resolve = done;
  });
  const fetchCount = jest.fn().mockReturnValue(count);
  const { user, rerender } = mountResults(
    <QueryResults {...props} fetchCount={fetchCount} />
  );
  await screen.findByText('First');
  await confirmBulkDelete(user);
  expect(fetchCount).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole('button', { name: queryText.bulkDelete() })
  ).toBeDisabled();
  rerender(
    <QueryResults
      {...props}
      executedQuery={serializeResource(props.queryResource!)}
      initialData={[[10, 'Fresh']]}
      totalCount={1}
    />
  );
  await act(async () => resolve(0));
  expect(screen.getByRole('heading', { name: 'Results: (0/1)' })).toBeVisible();
  expect(screen.getByText('Fresh')).toBeVisible();
});

// [QueryBuilder] Select two records while an earlier deletion is pending.
async function finishPagedDelete(
  complete: boolean,
  sameRun = false
): Promise<{
  readonly select: jest.Mock;
  readonly survivor: number;
  readonly removed: number;
  readonly button: HTMLElement;
}> {
  const { status, finish } = pendingDelete();
  const props = pagedResults(status);
  const { user, rerender } = mountResults(
    <QueryResults
      {...props}
      selection={sameRun ? props.selection : [emptySelection(), jest.fn()]}
    />
  );
  await screen.findByText('First');
  await confirmBulkDelete(user);

  const select = jest.fn();
  const survivor = 7;
  const removed = 6;
  const totalCount = complete ? 1 : props.fetchSize + 1;
  rerender(
    <QueryResults
      {...props}
      executedQuery={
        sameRun ? props.executedQuery : serializeResource(props.queryResource!)
      }
      fetchCount={jest.fn().mockResolvedValue(totalCount)}
      fetchResults={jest.fn().mockResolvedValue([[survivor, 'Seventh']])}
      initialData={[
        [removed, 'Sixth'],
        [survivor, 'Seventh'],
      ]}
      selection={[
        { mode: 'include', ids: new Set([removed, survivor]) },
        select,
      ]}
    />
  );
  await screen.findByText('Sixth');
  finish('SUCCESS');
  await waitFor(() =>
    expect(screen.queryByText('Sixth')).not.toBeInTheDocument()
  );
  return {
    select,
    survivor,
    removed,
    button: screen.getByRole('button', { name: queryText.bulkDelete() }),
  };
}

test('drops a selected child deleted with its parent in the same query', async () => {
  const { select, survivor, button } = await finishPagedDelete(true, true);
  expect(select).toHaveBeenLastCalledWith({
    mode: 'include',
    ids: new Set([survivor]),
  });
  expect(button).toBeEnabled();
});

test('requires a rerun for uncertain selections after a same-query cascade', async () => {
  const { select, removed, survivor, button } = await finishPagedDelete(
    false,
    true
  );
  expect(select).toHaveBeenLastCalledWith({
    mode: 'include',
    ids: new Set([removed, survivor]),
  });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('title', queryText.rerunBeforeBulkDelete());
});

test('keeps only surviving selections when the refreshed results are complete', async () => {
  const { select, survivor, button } = await finishPagedDelete(true);
  expect(select).toHaveBeenLastCalledWith({
    mode: 'include',
    ids: new Set([survivor]),
  });
  expect(button).toBeEnabled();
});

test('requires a rerun if a selected ID could be on an unloaded page', async () => {
  const { select, button } = await finishPagedDelete(false);
  expect(select).not.toHaveBeenCalled();
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('title', queryText.rerunBeforeBulkDelete());
});

// [QueryBuilder] A rerun can show only descendants of a deleted parent.
test.each(['Container', 'Taxon'] as const)(
  'refreshes a %s child after a parent is deleted from an earlier run',
  async (table) => {
    const { status, finish } = pendingDelete();
    const fields = makeFields(['name']);
    const queryResource = makeDataViewQuery(table, defaultDataViewQuery(table));
    const props: QueryResultsProps = {
      ...pagedResults(status),
      table: tables[table],
      queryResource,
      executedQuery: serializeResource(queryResource),
      totalCount: 1,
      initialData: [[1, 'Parent']],
      allFields: fields,
      displayedFields: fields,
      fieldSpecs: queryFieldsToFieldSpecs(table, fields).map(
        ([, spec]) => spec
      ),
    };
    const { user, rerender } = mountResults(<QueryResults {...props} />);
    await screen.findByText('Parent');
    await confirmBulkDelete(user);
    rerender(
      <QueryResults
        {...props}
        executedQuery={serializeResource(queryResource)}
        fetchCount={jest.fn().mockResolvedValue(0)}
        initialData={[[2, 'Child']]}
        selection={[emptySelection(), jest.fn()]}
      />
    );
    await screen.findByText('Child');
    finish('SUCCESS');
    expect(
      await screen.findByRole('heading', { name: 'Results: (0/0)' })
    ).toBeVisible();
    expect(screen.queryByText('Child')).not.toBeInTheDocument();
  }
);

test.each(['page', 'count'])(
  'waits for the pending rerun %s before refreshing after a bulk delete',
  async (pending) => {
    const { status, succeed } = pendingDelete();
    const props = pagedResults(status);
    const { user, rerender } = mountResults(<QueryResults {...props} />);
    await screen.findByText('First');
    await confirmBulkDelete(user);

    const rerun = {
      ...props,
      executedQuery: serializeResource(props.queryResource!),
      initialData: [[1, 'First']],
      fetchCount: jest.fn().mockResolvedValue(0),
    };
    rerender(
      pending === 'page' ? (
        <QueryResults {...props} isLoading totalCount={undefined} />
      ) : (
        <QueryResults {...rerun} totalCount={undefined} />
      )
    );
    await succeed();
    expect(rerun.fetchCount).not.toHaveBeenCalled();
    rerender(<QueryResults {...rerun} totalCount={1} />);

    expect(
      await screen.findByRole('heading', { name: 'Results: (0/0)' })
    ).toBeVisible();
    expect(rerun.fetchCount).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('First')).not.toBeInTheDocument();
  }
);

// [QueryBuilder] A split form save refreshes the same executed query
test.each(['count', 'page'])(
  'ignores a deletion %s that arrives after a form refresh',
  async (pending) => {
    const props = pagedResults();
    const count = pendingResponse<number>();
    const page = pendingResponse<readonly QueryResultRow[]>();
    const fetchCount = jest
      .fn()
      .mockReturnValueOnce(
        pending === 'count' ? count.promise : Promise.resolve(2)
      )
      .mockResolvedValue(1);
    const fetchResults = jest.fn().mockResolvedValue([[2, 'Saved']]);
    if (pending === 'page') fetchResults.mockReturnValueOnce(page.promise);
    const results = (refreshToken: number) => (
      <QueryResults
        {...props}
        fetchCount={fetchCount}
        fetchResults={fetchResults}
        refreshToken={refreshToken}
      />
    );
    const { user, rerender } = mountResults(results(0));
    await screen.findByText('First');
    await confirmBulkDelete(user);
    expect(fetchCount).toHaveBeenCalledTimes(1);
    expect(fetchResults).toHaveBeenCalledTimes(pending === 'page' ? 1 : 0);

    rerender(results(1));
    await screen.findByText('Saved');
    expect(fetchCount).toHaveBeenCalledTimes(2);
    await act(async () => {
      if (pending === 'count') count.resolve(0);
      else
        page.resolve([
          [2, 'Before save'],
          [3, 'Third'],
        ]);
    });

    expect(screen.getByText('Saved')).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Results: (0/1)' })
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: queryText.bulkDelete() })
    ).toHaveAttribute('title', queryText.rerunBeforeBulkDelete());
  }
);

// [QueryBuilder] A save can start while a bulk delete is running
test.each(['selected', 'whole query'])(
  'ignores a form refresh that returns after a %s deletion',
  async (mode) => {
    const { status, finish } = pendingDelete();
    const props = pagedResults(status);
    const wholeQuery = mode === 'whole query';
    const oldPage = pendingResponse<readonly QueryResultRow[]>();
    const fetchCount = jest
      .fn()
      .mockResolvedValueOnce(6)
      .mockResolvedValue(wholeQuery ? 0 : 5);
    const fetchResults = jest
      .fn()
      .mockReturnValueOnce(oldPage.promise)
      .mockResolvedValue([
        [2, 'Saved'],
        [3, 'Third'],
      ]);
    const initialData = [
      [1, 'First'],
      [wholeQuery ? 1 : 2, 'Second'],
    ];
    function Results({ refreshToken }: { readonly refreshToken: number }) {
      const selection = React.useState<QuerySelection>(emptySelection);
      return (
        <QueryResults
          {...props}
          initialData={initialData}
          fetchCount={fetchCount}
          fetchResults={fetchResults}
          refreshToken={refreshToken}
          selection={selection}
        />
      );
    }
    const { user, rerender } = mountResults(<Results refreshToken={0} />);
    const first = await screen.findByText('First');
    if (!wholeQuery) await user.click(first);
    await confirmBulkDelete(user);
    expect(status).toHaveBeenCalledTimes(1);
    rerender(<Results refreshToken={1} />);
    await waitFor(() => expect(fetchResults).toHaveBeenCalledWith(0));
    await act(async () => finish('SUCCESS'));
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    await act(async () => oldPage.resolve(initialData));
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: wholeQuery ? 'Results: (0/0)' : 'Results: (0/5)',
      })
    ).toBeVisible();
    if (!wholeQuery) {
      expect(screen.getByText('Saved')).toBeVisible();
      expect(
        screen.getByRole('button', { name: queryText.bulkDelete() })
      ).toHaveAttribute('title', queryText.rerunBeforeBulkDelete());
    }
  }
);

// [QueryBuilder] Do not give GeoMap an old exact count after editing a record
test('invalidates the map count before refreshed rows arrive', async () => {
  jest.spyOn(infiniteScroll, 'useInfiniteScroll').mockReturnValue({
    isFetching: false,
    handleScroll: jest.fn(),
  });
  const fields = makeFields(['latitude1', 'longitude1', 'localityId']);
  let rejectCount!: (error: Error) => void;
  const pendingCount = new Promise<number>((_, reject) => {
    rejectCount = reject;
  });
  const selection: QuerySelection = { mode: 'include', ids: new Set([1]) };
  const props = {
    table: tables.Locality,
    queryResource: undefined,
    fetchSize: 40,
    totalCount: 1,
    fetchCount: jest.fn().mockReturnValue(pendingCount),
    fetchResults: jest.fn().mockResolvedValue([]),
    fieldSpecs: queryFieldsToFieldSpecs('Locality', fields).map(
      ([, spec]) => spec
    ),
    displayedFields: fields,
    allFields: fields,
    initialData: [[1, 40, -80, 1]],
    selectedRows: [new Set<number>(), jest.fn()] as const,
    selection: [selection, jest.fn()] as const,
    executedQuery: serializeResource(
      makeDataViewQuery('Locality', defaultDataViewQuery('Locality'))
    ),
    onReRun: jest.fn(),
    createRecordSet: undefined,
    extraButtons: undefined,
  };
  const mapProps = () => jest.mocked(QueryToMap).mock.lastCall?.[0];
  const { rerender } = render(<QueryResults {...props} refreshToken={0} />);
  expect(mapProps()?.exactSelectedCount).toBe(1);
  const oldQuery = mapProps()?.selectedQuery;

  rerender(<QueryResults {...props} refreshToken={1} />);
  expect(mapProps()?.selectedQuery).not.toBe(oldQuery);
  expect(mapProps()?.exactSelectedCount).toBeUndefined();
  await act(async () => rejectCount(new Error('Query refresh failed')));
  expect(mapProps()?.exactSelectedCount).toBeUndefined();

  const rerunQuery = serializeResource(
    makeDataViewQuery('Locality', defaultDataViewQuery('Locality'))
  );
  const rerunData = [[2, 41, -81, 2]];
  const nextRefreshCount = new Promise<number>(() => undefined);
  const rerunProps = {
    ...props,
    executedQuery: rerunQuery,
    fetchCount: jest.fn().mockReturnValue(nextRefreshCount),
    initialData: rerunData,
    selection: [allSelection(), jest.fn()] as const,
    totalCount: 10_001,
  };
  rerender(<QueryResults {...rerunProps} refreshToken={1} />);
  expect(mapProps()?.exactSelectedCount).toBe(10_001);
  expect(await screen.findByText('41')).toBeInTheDocument();

  rerender(<QueryResults {...rerunProps} refreshToken={2} />);
  expect(mapProps()?.exactSelectedCount).toBeUndefined();
});

test.each([
  ['removing the first field', ['lastName'], ['New last']],
  ['removing the last field', ['firstName'], ['New first']],
  ['removing all displayed fields', [], []],
  ['reordering fields', ['lastName', 'firstName'], ['New last', 'New first']],
  [
    'adding a field',
    ['firstName', 'lastName', 'middleInitial'],
    ['New first', 'New last', 'M'],
  ],
])('renders matching rows and columns after %s', async (_, names, values) => {
  const fields = makeFields(['firstName', 'lastName']);
  const props = {
    table: tables.Agent,
    queryResource: undefined,
    fetchSize: 40,
    fetchResults: undefined,
    fetchCount: undefined,
    totalCount: 1,
    fieldSpecs: queryFieldsToFieldSpecs('Agent', fields).map(
      ([, fieldSpec]) => fieldSpec
    ),
    displayedFields: fields,
    allFields: fields,
    initialData: [[1, 'Old first', 'Old last']],
    selectedRows: [new Set<number>(), jest.fn()] as const,
    onReRun: jest.fn(),
    createRecordSet: undefined,
    extraButtons: undefined,
  };
  const { rerender } = render(<QueryResults {...props} />);
  await screen.findByText('Old first');
  expect(screen.getByText('Old last')).toBeInTheDocument();

  const newFields = makeFields(names);
  rerender(
    <QueryResults
      {...props}
      allFields={newFields}
      displayedFields={newFields}
      fieldSpecs={queryFieldsToFieldSpecs('Agent', newFields).map(
        ([, fieldSpec]) => fieldSpec
      )}
      initialData={names.length === 0 ? undefined : [[2, ...values]]}
    />
  );

  for (const value of values)
    expect(await screen.findByText(value)).toBeInTheDocument();
  expect(screen.queryByText('Old first')).not.toBeInTheDocument();
  expect(screen.queryByText('Old last')).not.toBeInTheDocument();
  expect(
    document.querySelectorAll('[data-query-results-cell-col]').length
  ).toBe(names.length);

  rerender(<QueryResults {...props} />);
  expect(await screen.findByText('Old first')).toBeInTheDocument();
  expect(screen.getByText('Old last')).toBeInTheDocument();
});

test('keeps repeated express-search fields aligned with result columns', async () => {
  const fields = makeFields(['lastName']);
  const fieldSpec = queryFieldsToFieldSpecs('Agent', fields)[0]?.[1];
  expect(fieldSpec).toBeDefined();

  render(
    <QueryResults
      allFields={fields}
      createRecordSet={undefined}
      displayedFields={fields}
      extraButtons={undefined}
      fetchCount={undefined}
      fetchResults={undefined}
      fetchSize={40}
      fieldSpecs={[fieldSpec!, fieldSpec!]}
      initialData={[[1, 'First value', 'Repeated value']]}
      isExpressSearch
      queryResource={undefined}
      selectedRows={[new Set<number>(), jest.fn()]}
      table={tables.Agent}
      totalCount={1}
      onReRun={jest.fn()}
    />
  );

  expect(await screen.findByText('First value')).toBeInTheDocument();
  expect(screen.getByText('Repeated value')).toBeInTheDocument();
  expect(
    document.querySelectorAll('[data-query-results-header-col]')
  ).toHaveLength(2);
});

// [QueryBuilder] Click result heading to change sort
test('clicking a results heading cycles the sort order', async () => {
  const fields = makeFields(['lastName']);
  const fieldSpecs = queryFieldsToFieldSpecs('Agent', fields).map(
    ([, fieldSpec]) => fieldSpec
  );
  const onSortChange = jest.fn();
  const props = {
    table: tables.Agent,
    queryResource: undefined,
    fetchSize: 40,
    fetchResults: undefined,
    fetchCount: undefined,
    totalCount: 1,
    fieldSpecs,
    displayedFields: fields,
    allFields: fields,
    initialData: [[1, 'Old last']],
    selectedRows: [new Set<number>(), jest.fn()] as const,
    onReRun: jest.fn(),
    createRecordSet: undefined,
    extraButtons: undefined,
  };
  const { rerender } = render(
    <QueryResults
      {...props}
      sortConfig={[undefined]}
      onSortChange={onSortChange}
    />
  );
  await screen.findByText('Old last');

  fireEvent.click(within(screen.getByRole('columnheader')).getByRole('button'));
  expect(onSortChange).toHaveBeenLastCalledWith(fieldSpecs[0], 'ascending');
  expect(onSortChange).toHaveBeenCalledTimes(1);

  rerender(
    <QueryResults
      {...props}
      sortConfig={['ascending']}
      onSortChange={onSortChange}
    />
  );
  expect(screen.getByText(commonText.ascending())).toBeInTheDocument();

  fireEvent.click(within(screen.getByRole('columnheader')).getByRole('button'));
  expect(onSortChange).toHaveBeenLastCalledWith(fieldSpecs[0], 'descending');
  expect(onSortChange).toHaveBeenCalledTimes(2);
});

// [QueryBuilder] Browse in Forms stays enabled when a selected row moves or stops matching
test.each([
  { beforePage: false, total: 4 },
  { beforePage: true, total: 3 },
])(
  'keeps Browse in Forms enabled during refresh (toggle before page: $beforePage)',
  async ({ beforePage, total }) => {
    jest.spyOn(infiniteScroll, 'useInfiniteScroll').mockReturnValue({
      isFetching: false,
      handleScroll: jest.fn(),
    });
    const ajax = jest.spyOn(ajaxModule, 'ajax').mockResolvedValue({
      data: { results: [] },
      status: Http.OK,
      response: new Response('', { status: Http.OK }),
    });
    const newRows = [
      [1, 'First'],
      [3, 'Third'],
    ] as const;
    let resolvePage!: (rows: typeof newRows) => void;
    const pendingPage = new Promise<typeof newRows>((resolve) => {
      resolvePage = resolve;
    });
    const fields = makeFields(['lastName']);
    const executedQuery = serializeResource(
      makeDataViewQuery('Agent', defaultDataViewQuery('Agent'))
    );
    const props = {
      table: tables.Agent,
      queryResource: undefined,
      fetchSize: 2,
      totalCount: 4,
      fetchCount: jest.fn().mockResolvedValue(total),
      fetchResults: jest.fn().mockReturnValue(pendingPage),
      fieldSpecs: queryFieldsToFieldSpecs('Agent', fields).map(
        ([, fieldSpec]) => fieldSpec
      ),
      displayedFields: fields,
      allFields: fields,
      initialData: [
        [1, 'First'],
        [2, 'Second'],
      ],
      selectedRows: [new Set<number>(), jest.fn()] as const,
      onReRun: jest.fn(),
      createRecordSet: undefined,
      extraButtons: undefined,
    };

    function Results({ refreshToken }: { readonly refreshToken: number }) {
      const [selection, setSelection] = React.useState(emptySelection);
      return (
        <QueryResults
          {...props}
          executedQuery={executedQuery}
          refreshToken={refreshToken}
          selection={[selection, setSelection]}
          showSelectionControls
        />
      );
    }

    const { rerender } = render(<Results refreshToken={0} />);
    fireEvent.click(await screen.findByText('First'));
    fireEvent.click(screen.getByText('Second'));
    expect(
      screen.getByRole('heading', { name: 'Results: (2/4)' })
    ).toBeVisible();

    rerender(<Results refreshToken={1} />);
    if (beforePage) fireEvent.click(screen.getByText('Second'));
    await act(async () => {
      resolvePage(newRows);
      await pendingPage;
    });
    expect(await screen.findByText('Third')).toBeVisible();
    expect(screen.queryByText('Second')).not.toBeInTheDocument();
    if (!beforePage) fireEvent.click(screen.getByText('First'));

    const browse = screen.getByRole('button', {
      name: queryText.browseInForms(),
    });
    expect(browse).toBeEnabled();
    expect(
      screen.getByRole('heading', { name: `Results: (1/${total})` })
    ).toBeVisible();

    expect(ajax).not.toHaveBeenCalled();
  }
);

test.each([false, true])(
  'row clicks add, range-select, and toggle result selections (query selection: %s)',
  async (useQuerySelection) => {
    const fields = makeFields(['lastName']);
    const props = {
      table: tables.Agent,
      queryResource: undefined,
      fetchSize: 40,
      fetchResults: undefined,
      fetchCount: undefined,
      totalCount: 3,
      fieldSpecs: queryFieldsToFieldSpecs('Agent', fields).map(
        ([, fieldSpec]) => fieldSpec
      ),
      displayedFields: fields,
      allFields: fields,
      initialData: [
        [1, 'First'],
        [2, 'Second'],
        [3, 'Third'],
      ],
      onReRun: jest.fn(),
      createRecordSet: undefined,
      extraButtons: undefined,
    };

    function ResultsWithSelection(): JSX.Element {
      const selectedRows = React.useState<ReadonlySet<number>>(new Set());
      const selection = React.useState<QuerySelection>(emptySelection);
      const executedQuery = React.useMemo(
        () =>
          serializeResource(
            makeDataViewQuery('Agent', defaultDataViewQuery('Agent'))
          ),
        []
      );
      return (
        <QueryResults
          {...props}
          selectedRows={selectedRows}
          {...(useQuerySelection ? { selection, executedQuery } : {})}
        />
      );
    }

    render(<ResultsWithSelection />);
    const firstResult = await screen.findByText('First');
    const secondResult = screen.getByText('Second');
    const thirdResult = screen.getByText('Third');
    const checkboxes = screen.getAllByRole('checkbox');

    fireEvent.click(firstResult);
    fireEvent.click(secondResult);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();
    expect(checkboxes[2]).not.toBeChecked();

    fireEvent.click(thirdResult, { shiftKey: true });
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();
    expect(checkboxes[2]).toBeChecked();

    fireEvent.click(secondResult);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).not.toBeChecked();
    expect(checkboxes[2]).toBeChecked();
  }
);

test.each([1, 3])(
  'preserves loaded pages and updates the count after deleting record %i',
  async (deletedId) => {
    const fields = makeFields(['lastName']);
    const fetchResults = jest.fn(async () => [
      [3, 'Third'],
      [4, 'Fourth'],
    ]);
    render(
      <QueryResults
        table={tables.Agent}
        queryResource={undefined}
        fetchSize={2}
        fetchResults={fetchResults}
        fetchCount={undefined}
        totalCount={4}
        fieldSpecs={queryFieldsToFieldSpecs('Agent', fields).map(
          ([, fieldSpec]) => fieldSpec
        )}
        displayedFields={fields}
        allFields={fields}
        initialData={[
          [1, 'First'],
          [2, 'Second'],
        ]}
        selectedRows={[new Set<number>(), jest.fn()]}
        onReRun={jest.fn()}
        createRecordSet={undefined}
        extraButtons={undefined}
        renderSplitPane={({ onDelete, onFetchMore }) => (
          <>
            <button onClick={() => onDelete(deletedId)}>Delete record</button>
            <button
              disabled={onFetchMore === undefined}
              onClick={() => void onFetchMore?.()}
            >
              Load more
            </button>
          </>
        )}
      />
    );

    await screen.findByText('Fourth');
    fireEvent.click(screen.getByRole('button', { name: 'Delete record' }));

    const names = ['First', 'Second', 'Third', 'Fourth'];
    await waitFor(() =>
      expect(screen.queryByText(names[deletedId - 1])).not.toBeInTheDocument()
    );
    for (const [index, name] of names.entries())
      if (index + 1 !== deletedId)
        expect(screen.getByText(name)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Results: (3)' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load more' })).toBeDisabled();
    fireEvent.scroll(screen.getByRole('table'));
    expect(fetchResults).toHaveBeenCalledTimes(1);
  }
);
