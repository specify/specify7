import React from 'react';

import { commonText } from '../../../localization/common';
import { localized } from '../../../utils/types';
import { mount } from '../../../tests/reactUtils';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { Dialog } from '../Dialog';
import { ResourceListTable } from '../ResourceListTable';

test('keeps the background inert until every modal closes, regardless of non-modal dialogs', () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  const view = (outer: boolean, inner: boolean, nonModal: boolean) => (
    <UnloadProtectsContext.Provider value={[]}>
      {outer && (
        <Dialog
          buttons={undefined}
          header={localized('Outer')}
          onClose={jest.fn()}
        >
          Outer content
        </Dialog>
      )}
      {inner && (
        <Dialog
          buttons={undefined}
          header={localized('Inner')}
          onClose={jest.fn()}
        >
          Inner content
        </Dialog>
      )}
      {nonModal && (
        <Dialog
          modal={false}
          buttons={undefined}
          header={localized('Filters')}
          onClose={jest.fn()}
        >
          Filter content
        </Dialog>
      )}
    </UnloadProtectsContext.Provider>
  );
  const { rerender, unmount } = mount(view(true, false, false));
  expect(root).toHaveAttribute('inert');
  rerender(view(true, true, true));
  expect(root).toHaveAttribute('inert');
  rerender(view(false, true, false));
  expect(root).toHaveAttribute('inert');
  rerender(view(false, false, false));
  expect(root).not.toHaveAttribute('inert');
  unmount();
  root.remove();
});

test('Escape invokes the configured dialog close shortcut', async () => {
  const onClose = jest.fn();
  const { user } = mount(
    <UnloadProtectsContext.Provider value={[]}>
      <Dialog buttons={undefined} header={commonText.close()} onClose={onClose}>
        Dialog content
      </Dialog>
    </UnloadProtectsContext.Provider>
  );

  await user.keyboard('{Escape}');

  expect(onClose).toHaveBeenCalledTimes(1);
});

test('only searchable lists retain the dialog size while mounted', () => {
  let container: HTMLDivElement | null = null;
  const view = (searchable: boolean) => (
    <UnloadProtectsContext.Provider value={[]}>
      <Dialog
        buttons={undefined}
        forwardRef={{
          container: (node) => {
            container = node;
          },
        }}
        header={commonText.close()}
        onClose={jest.fn()}
      >
        <ResourceListTable
          actionsClassName=""
          columns={[]}
          search={
            searchable
              ? { label: localized('Search'), value: '', onChange: jest.fn() }
              : undefined
          }
          sortConfig={{ sortField: 'name', ascending: true }}
          onSort={jest.fn()}
        >
          {null}
        </ResourceListTable>
      </Dialog>
    </UnloadProtectsContext.Provider>
  );
  const { rerender } = mount(view(false));
  const dialog = container as HTMLDivElement | null;
  if (dialog === null) throw new Error('Missing dialog');
  expect(dialog.style.minHeight).toBe('');
  Object.defineProperty(dialog, 'offsetHeight', {
    configurable: true,
    value: 450,
  });
  rerender(view(true));
  expect(dialog.style.minHeight).toContain('450px');
  Object.defineProperty(dialog, 'offsetHeight', { value: 150 });
  window.dispatchEvent(new Event('resize'));
  expect(dialog.style.minHeight).toContain('450px');
  rerender(view(false));
  expect(dialog.style.minHeight).toBe('');
});
