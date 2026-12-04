import { render } from '@testing-library/react';
import type Handsontable from 'handsontable';
import type { DetailedSettings } from 'handsontable/plugins/contextMenu';
import React from 'react';

import { commonText } from '../../../localization/common';
import { wbText } from '../../../localization/workbench';
import { requireContext } from '../../../tests/helpers';
import { tables } from '../../DataModel/tables';
import { WbCellMeta } from '../CellMeta';
import { WbSpreadsheet } from '../WbSpreadsheet';
import type { Workbench } from '../WbView';

const mockHotTable = jest.fn();

jest.mock('@handsontable/react-wrapper', () => {
  const { forwardRef } = jest.requireActual<typeof React>('react');
  return {
    HotTable: forwardRef((props: unknown, _ref) => {
      mockHotTable(props);
      return null;
    }),
  };
});

requireContext();

const newCell = [0, 0] as const;
const errorCell = [0, 1] as const;

function createWorkbench(): {
  readonly workbench: Workbench;
  readonly hot: Handsontable;
  readonly cellElements: Record<string, HTMLTableCellElement>;
  readonly comments: {
    readonly setCommentAtCell: jest.Mock;
    readonly updateCommentMeta: jest.Mock;
    readonly removeCommentAtCell: jest.Mock;
  };
  readonly select: (cell: readonly [number, number]) => void;
} {
  const cellElements: Record<string, HTMLTableCellElement> = {};
  const comments = {
    setCommentAtCell: jest.fn(),
    updateCommentMeta: jest.fn(),
    removeCommentAtCell: jest.fn(),
  };
  let selected: readonly [number, number] = newCell;
  const hot = {
    rootElement: document.createElement('div'),
    batch: jest.fn(),
    getSelected: () => [[...selected, ...selected]],
    toPhysicalRow: (row: number) => row,
    toPhysicalColumn: (col: number) => col,
    toVisualRow: (row: number) => row,
    toVisualColumn: (col: number) => col,
    getCell: (row: number, col: number) =>
      (cellElements[`${row}_${col}`] ??= document.createElement('td')),
    getPlugin: (name: string) => (name === 'comments' ? comments : undefined),
  } as unknown as Handsontable;
  const workbench = {
    hot,
    throttleRate: 0,
    data: [['', '']],
    dataset: { id: 1, columns: ['Catalog Number', 'Locality'] },
    mappings: undefined,
    disambiguation: { cellWasDisambiguated: () => false },
    validation: {
      uploadResults: {
        interestingRecords: [
          [[['collectionobject', 5, '']], [['locality', 7, '']]],
        ],
      },
    },
  } as unknown as Workbench;
  workbench.cells = new WbCellMeta(workbench);
  return {
    workbench,
    hot,
    cellElements,
    comments,
    select: (cell) => {
      selected = cell;
    },
  };
}

function renderUploadResultsMenuItem(
  workbench: Workbench,
  hot: Handsontable
): HTMLElement {
  render(
    <WbSpreadsheet
      checkDeletedFail={jest.fn()}
      data={workbench.data}
      dataset={workbench.dataset}
      hasBatchEditRolledBack={false}
      hot={hot}
      isResultsOpen={false}
      isUploaded
      mappings={undefined}
      setHotTable={jest.fn()}
      spreadsheetChanged={jest.fn()}
      workbench={workbench}
      onClickDisambiguate={jest.fn()}
    />
  );
  const { contextMenu } = mockHotTable.mock.calls.at(-1)![0] as {
    readonly contextMenu: DetailedSettings;
  };
  const { renderer } = (
    contextMenu.items as unknown as {
      readonly upload_results: {
        readonly renderer: (hot: Handsontable, wrapper: HTMLElement) => void;
      };
    }
  ).upload_results;
  const menuItem = document.createElement('div');
  const wrapper = document.createElement('div');
  menuItem.append(wrapper);
  renderer(hot, wrapper);
  return wrapper;
}

describe('new cells and error cells', () => {
  beforeEach(() => {
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);
  });

  afterEach(() => jest.restoreAllMocks());

  test('highlights a new cell and attaches the errors to an error cell', () => {
    const { workbench, cellElements, comments } = createWorkbench();

    workbench.cells.updateCellMeta(...newCell, 'isNew', true);
    workbench.cells.updateCellMeta(...errorCell, 'issues', [
      'Field is required',
    ]);

    expect(cellElements['0_0']).toHaveClass('wb-no-match-cell');
    expect(cellElements['0_1']).not.toHaveClass('wb-no-match-cell');
    expect(comments.setCommentAtCell).toHaveBeenCalledWith(
      ...errorCell,
      'Field is required'
    );
    expect(comments.updateCommentMeta).toHaveBeenCalledWith(...errorCell, {
      readOnly: true,
    });

    workbench.cells.updateCellMeta(...errorCell, 'issues', []);

    expect(comments.removeCommentAtCell).toHaveBeenCalledWith(...errorCell);
  });

  test('context menu of a new cell links to the record it created', () => {
    const { workbench, hot, select } = createWorkbench();
    workbench.cells.updateCellMeta(...newCell, 'isNew', true);
    select(newCell);

    const wrapper = renderUploadResultsMenuItem(workbench, hot);

    expect(wrapper.querySelector('a')).toHaveAttribute(
      'href',
      '/specify/view/collectionobject/5/'
    );
    expect(wrapper.parentElement).not.toHaveClass('htDisabled');
  });

  test('context menu of a new cell shows the icon of the created record table', () => {
    const { workbench, hot, select } = createWorkbench();
    workbench.cells.updateCellMeta(...newCell, 'isNew', true);
    select(newCell);

    const wrapper = renderUploadResultsMenuItem(workbench, hot);
    const link = wrapper.querySelector('a')!;
    const tableIcon = link.querySelector(':scope > svg[role="img"]');
    const externalLinkIcon = link.querySelector(
      `span[title="${commonText.opensInNewTab()}"] > svg`
    );

    expect(tableIcon).not.toBeNull();
    expect(tableIcon?.querySelector('title')).toHaveTextContent(
      tables.CollectionObject.label
    );
    expect(tableIcon?.querySelector('text')).toHaveTextContent('CO');
    expect(externalLinkIcon).toHaveAttribute('aria-hidden', 'true');
    expect(externalLinkIcon).not.toBe(tableIcon);
  });

  test('context menu of an error cell has no upload results', () => {
    const { workbench, hot, select } = createWorkbench();
    workbench.cells.updateCellMeta(...errorCell, 'issues', [
      'Field is required',
    ]);
    select(errorCell);

    const wrapper = renderUploadResultsMenuItem(workbench, hot);

    expect(wrapper).toHaveTextContent(wbText.noUploadResultsAvailable());
    expect(wrapper.parentElement).toHaveClass('htDisabled');
    expect(wrapper.querySelector('a')).toBeNull();
  });
});
