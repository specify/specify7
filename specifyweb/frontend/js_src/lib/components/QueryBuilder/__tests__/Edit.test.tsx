import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import React from 'react';

import { useIsModified } from '../../../hooks/useIsModified';
import { commonText } from '../../../localization/common';
import { queryText } from '../../../localization/query';
import { requireContext } from '../../../tests/helpers';
import * as backboneAjax from '../../../utils/ajax/backboneAjax';
import { LoadingContext } from '../../Core/Contexts';
import { addMissingFields } from '../../DataModel/addMissingFields';
import type { SerializedResource } from '../../DataModel/helperTypes';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import type { SpQuery } from '../../DataModel/types';
import { ResourceView } from '../../Forms/ResourceView';
import { userInformation } from '../../InitialContext/userInformation';
import { QueryEditButton } from '../Edit';
import { useQueryRefresh } from '../useQueryRefresh';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { QueryList } from '../../Toolbar/QueryListRow';

requireContext();

jest.mock('../../Forms/ResourceView', () => ({
  ResourceView: jest.fn(({ children, onClose }) => (
    <>
      <button type="button" onClick={onClose}>
        Close editor
      </button>
      {children}
    </>
  )),
}));
jest.mock('../Share', () => ({
  QuerySharingActions: ({
    onVersionChange,
  }: {
    readonly onVersionChange: (version?: number) => void;
  }) => (
    <button type="button" onClick={() => onVersionChange()}>
      Update sharing
    </button>
  ),
}));

afterEach(() => jest.restoreAllMocks());

test.each([true, false])(
  'keeps the newest accepted refresh when the older response arrives %s',
  async (olderLast) => {
    const original = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        version: 1,
        name: 'Original',
        contextTableId: tables.CollectionObject.tableId,
        fields: [],
      })
    );
    const oldSnapshot = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(original),
      version: 7,
      name: 'Older definition',
    });
    const newSnapshot = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(original),
      version: 8,
      name: 'Newer definition',
    });
    let resolveOld!: (query: SpecifyResource<SpQuery>) => void;
    let resolveNew!: (query: SpecifyResource<SpQuery>) => void;
    jest
      .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
      .mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (resolveNew = resolve)));
    const pending: Promise<unknown>[] = [];
    const refreshed = jest.fn();
    const { result } = renderHook(
      () => useQueryRefresh(original, undefined, refreshed),
      {
        wrapper: ({ children }) => (
          <LoadingContext.Provider
            value={(promise): void => {
              pending.push(promise);
            }}
          >
            {children}
          </LoadingContext.Provider>
        ),
      }
    );
    act(() => {
      result.current.refreshQuery();
      result.current.refreshQuery();
    });
    await act(async () => {
      if (olderLast) resolveNew(newSnapshot);
      else resolveOld(oldSnapshot);
      await pending[olderLast ? 1 : 0];
    });
    original.set('remarks', 'Unsaved local remarks');
    await act(async () => {
      if (olderLast) resolveOld(oldSnapshot);
      else resolveNew(newSnapshot);
      await pending[olderLast ? 0 : 1];
    });

    expect(serializeResource(original)).toMatchObject({
      version: 8,
      name: 'Newer definition',
      remarks: 'Unsaved local remarks',
    });
    expect(result.current.savedQuery.current).toMatchObject({
      version: 8,
      name: 'Newer definition',
    });
    expect(result.current.conflictDialog).toBeNull();
    expect(refreshed).toHaveBeenCalledTimes(olderLast ? 1 : 2);
  }
);

test('accepts a refresh with the same version', async () => {
  const original = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 8,
      name: 'Original',
      contextTableId: tables.CollectionObject.tableId,
      fields: [],
    })
  );
  const server = new tables.SpQuery.Resource<SpQuery>({
    ...serializeResource(original),
    name: 'Refreshed definition',
  });
  jest
    .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
    .mockResolvedValue(server);
  const refreshed = jest.fn();
  const { result } = renderHook(
    () => useQueryRefresh(original, undefined, refreshed),
    {
      wrapper: ({ children }) => (
        <LoadingContext.Provider
          value={(promise): void => {
            void promise;
          }}
        >
          {children}
        </LoadingContext.Provider>
      ),
    }
  );
  await act(async () => result.current.refreshQuery());

  expect(original.get('name')).toBe('Refreshed definition');
  expect(refreshed).toHaveBeenCalledTimes(1);
});

test('refetches until the acknowledged minimum version is available', async () => {
  const original = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 5,
      name: 'Original',
      contextTableId: tables.CollectionObject.tableId,
      fields: [],
    })
  );
  const snapshot = serializeResource(original);
  const stale = new tables.SpQuery.Resource<SpQuery>({
    ...snapshot,
    version: 6,
    name: 'Stale response',
  });
  const fresh = new tables.SpQuery.Resource<SpQuery>({
    ...snapshot,
    version: 7,
    name: 'Fresh response',
  });
  const fetch = jest
    .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
    .mockResolvedValueOnce(stale)
    .mockResolvedValueOnce(fresh);
  const pending: Promise<unknown>[] = [];
  const refreshed = jest.fn();
  const { result } = renderHook(
    () => useQueryRefresh(original, undefined, refreshed),
    {
      wrapper: ({ children }) => (
        <LoadingContext.Provider
          value={(promise): void => {
            pending.push(promise);
          }}
        >
          {children}
        </LoadingContext.Provider>
      ),
    }
  );
  await act(async () => {
    result.current.refreshQuery(7);
    await pending[0];
  });

  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.instances[0]).not.toBe(fetch.mock.instances[1]);
  expect(original.get('version')).toBe(7);
  expect(original.get('name')).toBe('Fresh response');
  expect(refreshed).toHaveBeenCalledTimes(1);
});

test('allows retrying a failed refresh without changing the query beforehand', async () => {
  const resource = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 5,
      name: 'Original',
      remarks: 'Original remarks',
      contextTableId: tables.CollectionObject.tableId,
      fields: [],
    })
  );
  const stale = new tables.SpQuery.Resource<SpQuery>({
    ...serializeResource(resource),
    version: 6,
    name: 'Stale',
  });
  const refreshed = new tables.SpQuery.Resource<SpQuery>({
    ...serializeResource(resource),
    version: 7,
    name: 'Refreshed',
  });
  const fetch = jest
    .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
    .mockRejectedValueOnce(new Error('Query GET failed'))
    .mockResolvedValueOnce(stale)
    .mockResolvedValueOnce(refreshed);
  const silentFetch = jest.spyOn(backboneAjax, 'hijackBackboneAjax');
  const pending: Promise<unknown>[] = [];
  function Harness(): JSX.Element {
    const { refreshQuery, conflictDialog } = useQueryRefresh(resource);
    return (
      <>
        <button type="button" onClick={() => refreshQuery(7)}>
          Refresh
        </button>
        {conflictDialog}
      </>
    );
  }
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <LoadingContext.Provider
        value={(promise): void => {
          pending.push(promise);
        }}
      >
        <Harness />
      </LoadingContext.Provider>
    </UnloadProtectsContext.Provider>
  );
  act(() => resource.set('remarks', 'Local draft'));

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await pending[0];
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Query GET failed'
  );
  expect(resource.get('version')).toBe(5);
  expect(resource.get('remarks')).toBe('Local draft');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(silentFetch).toHaveBeenNthCalledWith(
    1,
    [],
    expect.any(Function),
    undefined,
    'silent'
  );

  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.retryQueryRefresh() })
    );
    await pending[1];
  });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(resource.get('version')).toBe(7);
  expect(resource.get('name')).toBe('Refreshed');
  expect(resource.get('remarks')).toBe('Local draft');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test.each([false, true])(
  'a refresh marks the query unsaved only when local edits are retained (%s)',
  async (hasLocalEdits) => {
    const original = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        version: 1,
        name: 'Original',
        contextTableId: tables.CollectionObject.tableId,
        fields: [],
      })
    );
    // A sharing change advances the version without editing the definition
    const server = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(original),
      version: 2,
    });
    jest
      .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
      .mockResolvedValue(server);
    const { result } = renderHook(
      () => ({
        ...useQueryRefresh(original),
        isModified: useIsModified(original),
      }),
      {
        wrapper: ({ children }) => (
          <LoadingContext.Provider
            value={(promise): void => {
              void promise;
            }}
          >
            {children}
          </LoadingContext.Provider>
        ),
      }
    );
    if (hasLocalEdits)
      act(() => {
        original.set('remarks', 'Local remarks');
      });
    await act(async () => result.current.refreshQuery());

    expect(original.get('version')).toBe(2);
    expect(result.current.conflictDialog).toBeNull();
    expect(original.needsSaved).toBe(hasLocalEdits);
    expect(result.current.isModified).toBe(hasLocalEdits);
  }
);

test('invalidates pending conflicts and in-flight refreshes when the resource changes', async () => {
  const original = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 1,
      name: 'Original',
      contextTableId: tables.CollectionObject.tableId,
      fields: [],
    })
  );
  const snapshot = serializeResource(original);
  const conflict = new tables.SpQuery.Resource<SpQuery>({
    ...snapshot,
    version: 3,
    name: 'Version 3',
  });
  const replacement = new tables.SpQuery.Resource<SpQuery>({
    ...snapshot,
    version: 4,
    name: 'Local name',
  });
  let resolveOld!: (query: SpecifyResource<SpQuery>) => void;
  jest
    .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
    .mockResolvedValueOnce(conflict)
    .mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)));
  const pending: Promise<unknown>[] = [];
  const refreshed = jest.fn();
  function Harness({
    resource,
  }: {
    readonly resource: SpecifyResource<SpQuery>;
  }): JSX.Element {
    const { refreshQuery, conflictDialog } = useQueryRefresh(
      resource,
      undefined,
      refreshed
    );
    return (
      <>
        <button type="button" onClick={() => refreshQuery()}>
          Refresh
        </button>
        {conflictDialog}
      </>
    );
  }
  const wrapper = (resource: SpecifyResource<SpQuery>): JSX.Element => (
    <LoadingContext.Provider
      value={(promise): void => {
        pending.push(promise);
      }}
    >
      <UnloadProtectsContext.Provider value={[]}>
        <Harness resource={resource} />
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  const { rerender } = render(wrapper(original));
  original.set('name', 'Local name');
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await pending[0];
  });
  expect(screen.getByText(queryText.queryRefreshConflict())).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

  rerender(wrapper(replacement));
  expect(
    screen.queryByText(queryText.queryRefreshConflict())
  ).not.toBeInTheDocument();
  await act(async () => {
    resolveOld(
      new tables.SpQuery.Resource<SpQuery>({
        ...snapshot,
        version: 5,
        name: 'Old request',
      })
    );
    await pending[1];
  });
  expect(replacement.get('version')).toBe(4);
  expect(replacement.get('name')).toBe('Local name');
  expect(original.get('version')).toBe(1);
  expect(
    screen.queryByText(queryText.queryRefreshConflict())
  ).not.toBeInTheDocument();
  expect(refreshed).not.toHaveBeenCalled();
});

test.each(['unmount', 'rebind'] as const)(
  'ignores an in-flight refresh after %s',
  async (change) => {
    const original = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        version: 1,
        name: 'Original',
        contextTableId: tables.CollectionObject.tableId,
        fields: [],
      })
    );
    const replacement = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(original),
      id: 101,
    });
    const server = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(original),
      version: 2,
      name: 'Stale response',
    });
    let resolve!: (query: SpecifyResource<SpQuery>) => void;
    jest
      .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
      .mockReturnValueOnce(new Promise((done) => (resolve = done)))
      .mockResolvedValueOnce(server);
    const pending: Promise<unknown>[] = [];
    const refreshed = jest.fn();
    const event = jest.fn();
    original.on('query:refreshed', event);
    const { result, rerender, unmount } = renderHook(
      ({ resource }) => useQueryRefresh(resource, undefined, refreshed),
      {
        initialProps: { resource: original },
        wrapper: ({ children }) => (
          <LoadingContext.Provider
            value={(promise): void => {
              pending.push(promise);
            }}
          >
            {children}
          </LoadingContext.Provider>
        ),
      }
    );
    act(() => result.current.refreshQuery());
    if (change === 'unmount') unmount();
    else {
      rerender({ resource: replacement });
      rerender({ resource: original });
    }
    await act(async () => {
      resolve(server);
      await pending[0];
    });
    expect(original.get('name')).toBe('Original');
    expect(refreshed).not.toHaveBeenCalled();
    expect(event).not.toHaveBeenCalled();
    if (change === 'rebind') {
      await act(async () => {
        result.current.refreshQuery();
        await pending[1];
      });
      expect(original.get('name')).toBe('Stale response');
      expect(refreshed).toHaveBeenCalledTimes(1);
      expect(event).toHaveBeenCalledTimes(1);
    }
  }
);

test.each(['baseline', 'resource'] as const)(
  'does not apply a pending snapshot older than the current %s',
  async (advance) => {
    const resource = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        version: 1,
        name: 'Original',
        contextTableId: tables.CollectionObject.tableId,
        fields: [],
      })
    );
    const snapshot = serializeResource(resource);
    jest.spyOn(tables.SpQuery.Resource.prototype, 'fetch').mockResolvedValue(
      new tables.SpQuery.Resource<SpQuery>({
        ...snapshot,
        version: 3,
        name: 'Version 3',
      })
    );
    const refreshed = jest.fn();
    let savedQuery!: React.MutableRefObject<SerializedResource<SpQuery>>;
    function Harness(): JSX.Element {
      const state = useQueryRefresh(resource, undefined, refreshed);
      savedQuery = state.savedQuery;
      return (
        <>
          <button type="button" onClick={() => state.refreshQuery()}>
            Refresh
          </button>
          {state.conflictDialog}
        </>
      );
    }
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <Harness />
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    resource.set('name', 'Local name');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    });
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'server' },
    });
    if (advance === 'baseline')
      savedQuery.current = { ...snapshot, version: 4, name: 'Local name' };
    else resource.set('version', 4);
    fireEvent.click(screen.getByRole('button', { name: commonText.apply() }));
    expect(resource.get('name')).toBe('Local name');
    expect(resource.get('version')).toBe(advance === 'resource' ? 4 : 1);
    expect(refreshed).not.toHaveBeenCalled();
    expect(
      screen.queryByText(queryText.queryRefreshConflict())
    ).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.queryRefreshOutdated()
    );
    expect(
      screen.getByRole('button', { name: commonText.apply() })
    ).toBeDisabled();
  }
);

test('keeps the newest pending conflict when refreshes complete out of order', async () => {
  const resource = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 1,
      name: 'Original',
      specifyUser: userInformation.resource_uri,
      contextTableId: tables.CollectionObject.tableId,
      fields: [],
    })
  );
  const snapshot = serializeResource(resource);
  let resolveOlder!: (query: SpecifyResource<SpQuery>) => void;
  let resolveNewer!: (query: SpecifyResource<SpQuery>) => void;
  jest
    .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
    .mockReturnValueOnce(new Promise((resolve) => (resolveOlder = resolve)))
    .mockReturnValueOnce(new Promise((resolve) => (resolveNewer = resolve)));
  const pending: Promise<unknown>[] = [];
  render(
    <LoadingContext.Provider
      value={(promise): void => {
        pending.push(promise);
      }}
    >
      <UnloadProtectsContext.Provider value={[]}>
        <Editor resource={resource} onRefreshed={jest.fn()} />
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  resource.set('name', 'Local name');
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh query' }));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh query' }));
  await act(async () => {
    resolveNewer(
      new tables.SpQuery.Resource<SpQuery>({
        ...snapshot,
        version: 4,
        name: 'Version 4',
      })
    );
    await pending[1];
  });
  await act(async () => {
    resolveOlder(
      new tables.SpQuery.Resource<SpQuery>({
        ...snapshot,
        version: 3,
        name: 'Version 3',
      })
    );
    await pending[0];
  });
  expect(screen.getByText(/Version 4/)).toBeVisible();
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'server' },
  });
  fireEvent.click(screen.getByRole('button', { name: commonText.apply() }));
  expect(resource.get('version')).toBe(4);
  expect(resource.get('name')).toBe('Version 4');
});

test('allows applying a conflict when the resource has the same version', async () => {
  const resource = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 1,
      name: 'Original',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: userInformation.resource_uri,
      fields: [],
    })
  );
  jest.spyOn(tables.SpQuery.Resource.prototype, 'fetch').mockResolvedValue(
    new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(resource),
      version: 3,
      name: 'Version 3',
    })
  );
  const refreshed = jest.fn();
  render(
    <LoadingContext.Provider
      value={(promise): void => {
        void promise;
      }}
    >
      <UnloadProtectsContext.Provider value={[]}>
        <Editor resource={resource} onRefreshed={refreshed} />
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  resource.set('name', 'Local name');
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Refresh query' }));
  });
  resource.set('version', 3);
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'server' },
  });
  expect(
    screen.getByRole('button', { name: commonText.apply() })
  ).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: commonText.apply() }));
  expect(resource.get('version')).toBe(3);
  expect(resource.get('name')).toBe('Version 3');
  expect(refreshed).toHaveBeenCalledTimes(1);
});

test('restores name, remarks and owner on close and notifies ownership controls', () => {
  const resource = new tables.SpQuery.Resource<SpQuery>(
    addMissingFields('SpQuery', {
      id: 100,
      version: 1,
      name: 'Original name',
      remarks: 'Original remarks',
      isFavorite: false,
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: userInformation.resource_uri,
      fields: [],
    })
  );
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <QueryEditButton queryResource={resource} onRefresh={jest.fn()} />
    </UnloadProtectsContext.Provider>
  );

  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  resource.set('name', 'Discarded name');
  resource.set('remarks', 'Discarded remarks');
  resource.set('isFavorite', true);
  resource.set(
    'specifyUser',
    `/api/specify/specifyuser/${userInformation.id + 1}/`
  );
  const ownerChanged = jest.fn();
  resource.on('change:specifyuser', ownerChanged);
  fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));

  expect(resource.get('name')).toBe('Original name');
  expect(resource.get('remarks')).toBe('Original remarks');
  expect(resource.get('isFavorite')).toBe(true);
  expect(resource.get('specifyUser')).toBe(userInformation.resource_uri);
  expect(ownerChanged).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  expect(screen.getByRole('button', { name: 'Close editor' })).toBeVisible();
});

test('saves builder metadata against the refreshed server filters', () => {
  const saved = addMissingFields('SpQuery', {
    id: 100,
    version: 1,
    name: 'Saved',
    contextTableId: tables.CollectionObject.tableId,
    specifyUser: userInformation.resource_uri,
    fields: [
      addMissingFields('SpQueryField', {
        id: 101,
        stringId: '1.collectionobject.catalognumber',
        tableList: '1',
        fieldName: 'CatalogNumber',
        position: 0,
        operStart: 1,
        startValue: 'Saved filter',
      }),
    ],
  });
  const builder = new tables.SpQuery.Resource<SpQuery>({
    ...saved,
    fields: [{ ...saved.fields[0], startValue: 'Builder filter' }],
  });
  const refresh = jest.fn();
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <QueryEditButton
        savedDefinition={saved}
        queryResource={builder}
        onRefresh={refresh}
      />
    </UnloadProtectsContext.Provider>
  );
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  const form = jest.mocked(ResourceView).mock.calls.at(-1)![0];
  const draft = form.resource as SpecifyResource<SpQuery>;
  expect(draft).not.toBe(builder);
  expect(serializeResource(draft).fields[0].startValue).toBe('Saved filter');
  draft.set('name', 'Metadata edit');
  const server = {
    ...saved,
    version: 2,
    remarks: 'Server remarks',
    fields: [{ ...saved.fields[0], startValue: 'Server filter' }],
  };
  act(() => {
    builder.trigger('query:refreshed', {
      baseline: saved,
      server,
      resolutions: {},
    });
  });
  expect(serializeResource(draft)).toMatchObject({
    name: 'Metadata edit',
    remarks: 'Server remarks',
    version: 2,
    fields: [{ startValue: 'Server filter' }],
  });
  draft.set('specifyUser', '/api/specify/specifyuser/999/');
  act(() => form.onSaving!(jest.fn()));
  expect(draft.get('specifyUser')).toBe(saved.specifyUser);
  expect(draft.get('name')).toBe('Metadata edit');
  act(() => form.onSaved!());
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(serializeResource(builder).fields[0].startValue).toBe(
    'Builder filter'
  );
  expect(screen.queryByRole('button', { name: 'Close editor' })).toBeNull();
});

test('preserves an open query list editor across list refreshes', () => {
  const query = addMissingFields('SpQuery', {
    id: 100,
    version: 1,
    name: 'Original name',
    remarks: 'Original remarks',
    contextTableId: tables.CollectionObject.tableId,
    specifyUser: userInformation.resource_uri,
    fields: [],
  });
  const row = (record: typeof query): JSX.Element => (
    <UnloadProtectsContext.Provider value={[]}>
      <table>
        <tbody>
          <QueryList
            cloneState={{ confirmClone: false, clonePending: false }}
            isReadOnly={false}
            query={record}
            onCloneStateChange={jest.fn()}
          />
        </tbody>
      </table>
    </UnloadProtectsContext.Provider>
  );
  const { rerender } = render(row(query));
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  const draft = jest.mocked(ResourceView).mock.calls.at(-1)![0]
    .resource as SpecifyResource<SpQuery>;
  act(() => {
    draft.set('name', 'Draft name');
    draft.set('remarks', 'Draft remarks');
  });

  const refreshed = {
    ...query,
    version: 2,
    name: 'Refreshed name',
    remarks: 'Refreshed remarks',
  };
  rerender(row(refreshed));
  const active = jest.mocked(ResourceView).mock.calls.at(-1)![0]
    .resource as SpecifyResource<SpQuery>;
  expect(active).toBe(draft);
  expect(active.get('name')).toBe('Draft name');
  expect(active.get('remarks')).toBe('Draft remarks');
  expect(screen.getByRole('link', { name: /refreshed name/i })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  const reopened = jest.mocked(ResourceView).mock.calls.at(-1)![0]
    .resource as SpecifyResource<SpQuery>;
  expect(reopened).not.toBe(draft);
  expect(reopened.get('name')).toBe('Refreshed name');
  expect(reopened.get('remarks')).toBe('Refreshed remarks');
  expect(reopened.get('version')).toBe(2);
});

test('refreshes sharing changes against the open query list draft', async () => {
  const query = addMissingFields('SpQuery', {
    id: 100,
    version: 1,
    name: 'Original name',
    isFavorite: false,
    contextTableId: tables.CollectionObject.tableId,
    specifyUser: userInformation.resource_uri,
    fields: [],
  });
  const refreshed = { ...query, version: 2, isFavorite: true };
  jest
    .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
    .mockResolvedValue(new tables.SpQuery.Resource<SpQuery>(refreshed));
  const pending: Promise<unknown>[] = [];
  const sharingChanged = jest.fn();
  const row = (record: typeof query): JSX.Element => (
    <LoadingContext.Provider
      value={(promise): void => {
        pending.push(promise);
      }}
    >
      <UnloadProtectsContext.Provider value={[]}>
        <table>
          <tbody>
            <QueryList
              cloneState={{ confirmClone: false, clonePending: false }}
              isReadOnly={false}
              query={record}
              onCloneStateChange={jest.fn()}
              onSharingChange={sharingChanged}
            />
          </tbody>
        </table>
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  const { rerender } = render(row(query));
  fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
  const draft = jest.mocked(ResourceView).mock.calls.at(-1)![0]
    .resource as SpecifyResource<SpQuery>;
  draft.set('name', 'Draft name');
  rerender(row(refreshed));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Update sharing' }));
    await Promise.all(pending);
  });

  expect(sharingChanged).toHaveBeenCalledTimes(1);
  expect(draft.get('name')).toBe('Draft name');
  expect(draft.get('version')).toBe(2);
  expect(draft.get('isFavorite')).toBe(true);
});

function Editor({
  resource,
  onRefreshed,
}: {
  readonly resource: SpecifyResource<SpQuery>;
  readonly onRefreshed: () => void;
}): JSX.Element {
  const { refreshQuery, conflictDialog } = useQueryRefresh(
    resource,
    undefined,
    onRefreshed
  );
  return (
    <>
      <QueryEditButton queryResource={resource} onRefresh={refreshQuery} />
      <button type="button" onClick={() => refreshQuery()}>
        Refresh query
      </button>
      {conflictDialog}
    </>
  );
}

test.each([true, false])(
  'reloads the definition before adopting the sharing version (success: %s)',
  async (success) => {
    const original = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        name: 'Original definition',
        version: 1,
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
        fields: [
          addMissingFields('SpQueryField', {
            id: 101,
            stringId: '1.collectionobject.catalognumber',
            tableList: '1',
            fieldName: 'CatalogNumber',
            position: 0,
            operStart: 1,
            startValue: 'Original filter',
          }),
        ],
      })
    );
    const current = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        ...serializeResource(original),
        name: 'Current definition',
        version: 8,
        fields: [
          addMissingFields('SpQueryField', {
            id: 101,
            stringId: '1.collectionobject.catalognumber',
            tableList: '1',
            fieldName: 'CatalogNumber',
            position: 0,
            operStart: 1,
            startValue: 'Current filter',
          }),
        ],
      })
    );
    let resolveReload!: (query: SpecifyResource<SpQuery>) => void;
    let rejectReload!: (error: Error) => void;
    const reload = new Promise<SpecifyResource<SpQuery>>((resolve, reject) => {
      resolveReload = resolve;
      rejectReload = reject;
    });
    const fetch = jest
      .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
      .mockReturnValue(reload);
    const pending: Promise<unknown>[] = [];
    const refreshed = jest.fn();
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          pending.push(promise);
          void promise.catch(() => undefined);
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <Editor resource={original} onRefreshed={refreshed} />
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
    const resource = jest.mocked(ResourceView).mock.calls.at(-1)![0]
      .resource as SpecifyResource<SpQuery>;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh query' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.instances[0]).not.toBe(resource);
    expect(resource.get('version')).toBe(1);
    expect(resource.get('name')).toBe('Original definition');
    expect(resource).toBe(original);
    original.set('remarks', 'Unsaved local remarks');

    await act(async () => {
      if (success) {
        resolveReload(current);
        await pending[0];
      } else {
        rejectReload(new Error('Reload failed'));
        await pending[0];
      }
    });
    expect(resource.get('version')).toBe(success ? 8 : 1);
    expect(resource.get('remarks')).toBe('Unsaved local remarks');
    expect(refreshed).toHaveBeenCalledTimes(success ? 1 : 0);
    expect(resource.get('name')).toBe(
      success ? 'Current definition' : 'Original definition'
    );
    expect(serializeResource(resource).fields[0].startValue).toBe(
      success ? 'Current filter' : 'Original filter'
    );
    if (!success) {
      expect(screen.getByRole('alert')).toHaveTextContent('Reload failed');
      expect(
        screen.getByRole('button', { name: queryText.retryQueryRefresh() })
      ).toBeVisible();
    }
  }
);

test.each(['local', 'server', 'cancel'] as const)(
  'keeps the old version until overlapping edits are resolved (%s)',
  async (choice) => {
    const original = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        version: 1,
        name: 'Original',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
        fields: [],
      })
    );
    const server = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(original),
      name: 'Server name',
      remarks: 'Server remarks',
      version: 8,
    });
    jest
      .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
      .mockResolvedValue(server);
    const refreshed = jest.fn();
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <Editor resource={original} onRefreshed={refreshed} />
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
    original.set('name', 'Local name');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh query' }));
    });
    expect(original.get('version')).toBe(1);
    expect(original.get('name')).toBe('Local name');
    expect(refreshed).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: commonText.apply() })
    ).toBeDisabled();
    if (choice === 'cancel') {
      fireEvent.click(
        screen.getByRole('button', { name: commonText.cancel() })
      );
      expect(original.get('version')).toBe(1);
      expect(original.get('name')).toBe('Local name');
      return;
    }
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: choice },
    });
    fireEvent.click(screen.getByRole('button', { name: commonText.apply() }));
    expect(original.get('version')).toBe(8);
    expect(original.get('name')).toBe(
      choice === 'local' ? 'Local name' : 'Server name'
    );
    expect(original.get('remarks')).toBe('Server remarks');
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText(queryText.queryRefreshConflict())
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
    expect(original.get('name')).toBe('Server name');
    expect(original.get('remarks')).toBe('Server remarks');
  }
);

test.each(['local', 'server'] as const)(
  'preserves the %s conflict resolution for edits made before opening the editor',
  async (choice) => {
    const resource = new tables.SpQuery.Resource<SpQuery>(
      addMissingFields('SpQuery', {
        id: 100,
        version: 1,
        name: 'Original',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
        fields: [],
      })
    );
    const server = new tables.SpQuery.Resource<SpQuery>({
      ...serializeResource(resource),
      version: 8,
      name: 'Server name',
    });
    jest
      .spyOn(tables.SpQuery.Resource.prototype, 'fetch')
      .mockResolvedValue(server);
    render(
      <LoadingContext.Provider value={(promise): void => void promise}>
        <UnloadProtectsContext.Provider value={[]}>
          <Editor resource={resource} onRefreshed={jest.fn()} />
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    resource.set('name', 'Earlier local name');
    fireEvent.click(screen.getByRole('button', { name: commonText.edit() }));
    resource.set('name', 'Dialog name');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh query' }));
    });
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: choice },
    });
    fireEvent.click(screen.getByRole('button', { name: commonText.apply() }));
    fireEvent.click(screen.getByRole('button', { name: 'Close editor' }));
    expect(resource.get('name')).toBe(
      choice === 'local' ? 'Earlier local name' : 'Server name'
    );
  }
);
