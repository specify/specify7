import { renderHook } from '@testing-library/react';
import type Handsontable from 'handsontable';
import React from 'react';

import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { getCache } from '../../../utils/cache';
import { LoadingContext } from '../../Core/Contexts';
import { schema } from '../../DataModel/schema';
import type { Dataset } from '../../WbPlanView/Wrapped';
import { useHotHooks } from '../hooks';
import type { Workbench } from '../WbView';

requireContext();

const datasetId = 1;

/*
 * Visual column order after the user dragged "Species" (physical column 2)
 * in front of the other columns
 */
const visualToPhysical = [2, 0, 1];

function renderGridHooks(): {
  readonly hooks: ReturnType<typeof useHotHooks>;
  readonly dataset: Dataset;
  readonly loading: jest.Mock;
} {
  const dataset = {
    id: datasetId,
    columns: ['Catalog Number', 'Genus', 'Species'],
    visualorder: null,
  } as unknown as Dataset;
  const hot = {
    rootElement: document.createElement('div'),
    toPhysicalColumn: (visualCol: number) => visualToPhysical[visualCol],
  } as unknown as Handsontable;
  const workbench = {
    dataset,
    hot,
    mappings: undefined,
    cells: { indexedCellMeta: undefined },
  } as unknown as Workbench;
  const loading = jest.fn();
  const { result } = renderHook(
    () =>
      useHotHooks({
        workbench,
        physicalColToMappingCol: () => undefined,
        spreadsheetChanged: jest.fn(),
        checkDeletedFail: jest.fn(() => false),
        isReadOnly: false,
        isResultsOpen: false,
      }),
    {
      wrapper: ({ children }) => (
        <LoadingContext.Provider value={loading}>
          {children}
        </LoadingContext.Provider>
      ),
    }
  );
  return { hooks: result.current, dataset, loading };
}

describe('rearranging, resizing, and sorting columns', () => {
  overrideAjax(`/api/workbench/dataset/${datasetId}/`, '', {
    method: 'PUT',
    body: { visualorder: visualToPhysical },
  });

  beforeEach(() => {
    // Use the character-count fallback for measuring header text
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);
  });

  afterEach(() => jest.restoreAllMocks());

  test('saves the new column order after a column is rearranged', async () => {
    const { hooks, dataset, loading } = renderGridHooks();

    hooks.afterColumnMove!([2], 0, 0, true, true);

    expect(dataset.visualorder).toEqual(visualToPhysical);
    expect(loading).toHaveBeenCalledTimes(1);
    await loading.mock.calls[0][0];
  });

  test('does not let a column be resized narrower than its header', () => {
    const { hooks } = renderGridHooks();
    // "Species" is 7 characters: 7 * 7px of text + 72px for icon and padding
    const headerMinWidth = 121;

    expect(hooks.modifyColWidth!(30, 0)).toBe(headerMinWidth);
    expect(hooks.modifyColWidth!(300, 0)).toBe(300);
  });

  test('remembers ascending, descending, and neutral sort orders', async () => {
    const { hooks } = renderGridHooks();
    const getSortConfig = () =>
      getCache(
        'workBenchSortConfig',
        `${schema.domainLevelIds.collection}_${datasetId}`
      );

    await hooks.afterColumnSort!([], [{ column: 0, sortOrder: 'asc' }]);
    expect(getSortConfig()).toEqual([
      { column: 0, sortOrder: 'asc', physicalCol: 2 },
    ]);

    await hooks.afterColumnSort!(
      [{ column: 0, sortOrder: 'asc' }],
      [{ column: 0, sortOrder: 'desc' }]
    );
    expect(getSortConfig()).toEqual([
      { column: 0, sortOrder: 'desc', physicalCol: 2 },
    ]);

    await hooks.afterColumnSort!([{ column: 0, sortOrder: 'desc' }], []);
    expect(getSortConfig()).toEqual([]);
  });
});
