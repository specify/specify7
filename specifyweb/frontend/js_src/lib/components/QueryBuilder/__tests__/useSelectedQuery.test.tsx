import { act, renderHook, waitFor } from '@testing-library/react';

import { requireContext } from '../../../tests/helpers';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import {
  defaultDataViewQuery,
  makeDataViewQuery,
} from '../../DataViews/queries';
import { serializeResource } from '../../DataModel/serializers';
import type { SelectedQuery } from '../selection';
import { allSelection, emptySelection, selectRecords } from '../selection';
import {
  fetchSelectedQuery,
  useSelectedQueryCount,
  useSelectedQueryResults,
} from '../useSelectedQuery';

requireContext();

function selectedQuery(): SelectedQuery {
  return {
    query: {
      ...serializeResource(
        makeDataViewQuery('Agent', defaultDataViewQuery('Agent'))
      ),
      collectionId: 2,
      recordSetId: 4,
    },
    selection: emptySelection(),
  };
}

function response(
  data:
    | { readonly count: number }
    | { readonly results: readonly (readonly number[])[] }
) {
  return {
    data,
    status: Http.OK,
    response: new Response('', { status: Http.OK }),
  };
}

afterEach(() => jest.restoreAllMocks());

test('empty and all selections use known counts without requesting IDs or counts', () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const query = selectedQuery();
  const { result, rerender } = renderHook(
    (query: SelectedQuery) => useSelectedQueryCount(query, 1_000_000, []).count,
    { initialProps: query }
  );
  expect(result.current).toBe(0);
  rerender({ ...query, selection: allSelection() });
  expect(result.current).toBe(1_000_000);
  expect(ajax).not.toHaveBeenCalled();
});

test('counts included records locally when selecting and deselecting rows', () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const query = selectedQuery();
  const selected = {
    ...query,
    selection: selectRecords(emptySelection(), [2, 5], true),
  };
  const { result, rerender } = renderHook(
    (selectedQuery: SelectedQuery) =>
      useSelectedQueryCount(selectedQuery, 100, [[2], [5]]).count,
    { initialProps: selected }
  );
  expect(result.current).toBe(2);
  rerender({
    ...selected,
    selection: selectRecords(selected.selection, [2], false),
  });
  expect(result.current).toBe(1);
  expect(ajax).not.toHaveBeenCalled();
});

test('counts deselections from all records locally without requesting a count', () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const query = selectedQuery();
  const deselected = {
    ...query,
    selection: selectRecords(allSelection(), [2], false),
  };
  const { result } = renderHook(
    () => useSelectedQueryCount(deselected, 100, [[2], [3]]).count
  );
  expect(result.current).toBe(99);
  expect(ajax).not.toHaveBeenCalled();
});

test('counts excluded record IDs locally', () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const query = selectedQuery();
  const selected = {
    ...query,
    selection: selectRecords(allSelection(), [2, 5], false),
  };
  const { result } = renderHook(
    () => useSelectedQueryCount(selected, 100, [[2], [5], [7]]).count
  );
  expect(result.current).toBe(98);
  expect(ajax).not.toHaveBeenCalled();
});

test('counts duplicate result rows for the same record', () => {
  const query = selectedQuery();
  const results = [[2], [2], [5]];
  const selected = {
    ...query,
    selection: selectRecords(emptySelection(), [2], true),
  };
  const { result, rerender } = renderHook(
    (selectedQuery: SelectedQuery) =>
      useSelectedQueryCount(selectedQuery, 3, results).count,
    { initialProps: selected }
  );
  expect(result.current).toBe(2);
  rerender({
    ...selected,
    selection: selectRecords(allSelection(), [2], false),
  });
  expect(result.current).toBe(1);
});

// [QueryBuilder] Only estimate selected rows that could still be off-page
test.each([
  { totalCount: 1, rows: [[2]], expected: 1 },
  { totalCount: 3, rows: [[2], undefined, [3]], expected: 2 },
])(
  'bounds the selected count by the unloaded rows ($expected)',
  ({ totalCount, rows, expected }) => {
    const ajax = jest.spyOn(ajaxModule, 'ajax');
    const selected = {
      ...selectedQuery(),
      selection: selectRecords(emptySelection(), [2, 5, 7], true),
    };
    const { result } = renderHook(
      () => useSelectedQueryCount(selected, totalCount, rows).count
    );
    expect(result.current).toBe(expected);
    expect(ajax).not.toHaveBeenCalled();
  }
);

// [QueryBuilder] Keep the count when an unchecked record moves off-page
test('keeps refreshed counts when a deselected row leaves the page', async () => {
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockResolvedValue(response({ count: 3 }));
  const query = selectedQuery();
  const selected = {
    ...query,
    selection: selectRecords(emptySelection(), [2, 5], true),
  };
  const { result, rerender } = renderHook(
    ({ selectedQuery, refreshToken, results }) =>
      useSelectedQueryCount(selectedQuery, 100, results, refreshToken).count,
    {
      initialProps: {
        selectedQuery: selected,
        refreshToken: 0,
        results: [[2], [5]],
      },
    }
  );
  expect(result.current).toBe(2);
  expect(ajax).not.toHaveBeenCalled();

  const refreshed = { ...selected };
  rerender({
    selectedQuery: refreshed,
    refreshToken: 1,
    results: [[2], [3]],
  });
  await waitFor(() => expect(result.current).toBe(3));
  expect(ajax).toHaveBeenCalledTimes(1);
  expect(ajax.mock.calls[0][1]?.body).toEqual(
    expect.objectContaining({
      countonly: true,
      selection: { mode: 'include', ids: [2, 5] },
    })
  );

  const deselected = {
    ...refreshed,
    selection: selectRecords(refreshed.selection, [2], false),
  };
  rerender({
    selectedQuery: deselected,
    refreshToken: 1,
    results: [[2], [3]],
  });
  expect(result.current).toBe(2);

  rerender({
    selectedQuery: deselected,
    refreshToken: 1,
    results: [[3], [7]],
  });
  expect(result.current).toBe(2);

  rerender({
    selectedQuery: deselected,
    refreshToken: 1,
    results: [[2], [2], [3]],
  });
  expect(result.current).toBe(1);

  rerender({
    selectedQuery: deselected,
    refreshToken: 1,
    results: [[2], [3]],
  });
  expect(result.current).toBe(1);
  expect(ajax).toHaveBeenCalledTimes(1);
});

test('keeps refreshed off-page counts for excluded rows', async () => {
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockResolvedValue(response({ count: 8 }));
  const query = selectedQuery();
  const selected = {
    ...query,
    selection: selectRecords(allSelection(), [2, 5], false),
  };
  const { result, rerender } = renderHook(
    ({ selectedQuery, refreshToken, results }) =>
      useSelectedQueryCount(selectedQuery, 10, results, refreshToken).count,
    {
      initialProps: {
        selectedQuery: selected,
        refreshToken: 0,
        results: [[2], [3]],
      },
    }
  );
  expect(result.current).toBe(9);

  const refreshed = { ...selected };
  rerender({
    selectedQuery: refreshed,
    refreshToken: 1,
    results: [[2], [3]],
  });
  await waitFor(() => expect(result.current).toBe(8));

  const deselected = {
    ...refreshed,
    selection: selectRecords(refreshed.selection, [3], false),
  };
  rerender({
    selectedQuery: deselected,
    refreshToken: 1,
    results: [[2], [3]],
  });
  expect(result.current).toBe(7);

  rerender({
    selectedQuery: deselected,
    refreshToken: 1,
    results: [[2], [7]],
  });
  expect(result.current).toBe(7);
  expect(ajax).toHaveBeenCalledTimes(1);

  rerender({
    selectedQuery: {
      ...refreshed,
      selection: allSelection(),
    },
    refreshToken: 1,
    results: [[2], [3]],
  });
  expect(result.current).toBe(10);
  expect(ajax).toHaveBeenCalledTimes(1);

  rerender({
    selectedQuery: {
      ...refreshed,
      selection: selectRecords(allSelection(), [3], false),
    },
    refreshToken: 1,
    results: [[2], [3]],
  });
  expect(result.current).toBe(9);
  expect(ajax).toHaveBeenCalledTimes(1);
});

test('fetches selected rows lazily with a bounded page and the executed query context', async () => {
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockResolvedValue(response({ results: [[2], [5]] }));
  const query = selectedQuery();
  const selected = { ...query, selection: allSelection() };
  const { result, rerender } = renderHook(
    (active: boolean) => useSelectedQueryResults(selected, active, 100),
    { initialProps: false }
  );
  expect(ajax).not.toHaveBeenCalled();
  rerender(true);
  await waitFor(() => expect(result.current.results[0]).toEqual([[2], [5]]));
  expect(ajax.mock.calls[0][1]?.body).toEqual(
    expect.objectContaining({
      countonly: false,
      limit: 40,
      offset: 0,
      collectionid: 2,
      recordsetid: 4,
      selection: { mode: 'exclude', ids: [] },
    })
  );
  await act(async () => {
    await fetchSelectedQuery(selected, 80);
  });
  expect(ajax.mock.calls[1][1]?.body).toEqual(
    expect.objectContaining({ offset: 80, limit: 40 })
  );
});

test('fetches deselected records using an exclude selection', async () => {
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockResolvedValue(response({ results: [[3]] }));
  const query = selectedQuery();
  const deselected = {
    ...query,
    selection: selectRecords(allSelection(), [2], false),
  };
  const { result } = renderHook(() =>
    useSelectedQueryResults(deselected, true, 99)
  );
  await waitFor(() => expect(result.current.results[0]).toEqual([[3]]));
  expect(ajax.mock.calls[0][1]?.body).toEqual(
    expect.objectContaining({
      countonly: false,
      selection: { mode: 'exclude', ids: [2] },
    })
  );
});

test('deselect all does not fetch an unrestricted query', async () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const query = selectedQuery();
  const { result } = renderHook(() => useSelectedQueryResults(query, true, 0));
  await waitFor(() => expect(result.current.results[0]).toEqual([]));
  expect(ajax).not.toHaveBeenCalled();
});

test('ignores a stale page after the selection changes', async () => {
  let resolve!: (value: ReturnType<typeof response>) => void;
  const pending = new Promise<ReturnType<typeof response>>((done) => {
    resolve = done;
  });
  jest
    .spyOn(ajaxModule, 'ajax')
    .mockReturnValueOnce(pending)
    .mockResolvedValue(response({ results: [[7]] }));
  const query = selectedQuery();
  const first = {
    ...query,
    selection: selectRecords(emptySelection(), [2], true),
  };
  const second = {
    ...query,
    selection: selectRecords(emptySelection(), [7], true),
  };
  const { result, rerender } = renderHook(
    (selected: SelectedQuery) => useSelectedQueryResults(selected, true, 1),
    { initialProps: first }
  );
  rerender(second);
  await waitFor(() => expect(result.current.results[0]).toEqual([[7]]));
  await act(async () => resolve(response({ results: [[2]] })));
  expect(result.current.results[0]).toEqual([[7]]);
});
