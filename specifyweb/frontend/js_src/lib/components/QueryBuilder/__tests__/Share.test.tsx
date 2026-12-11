import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { queryText } from '../../../localization/query';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { LoadingContext } from '../../Core/Contexts';
import { QuerySharingActions } from '../Share';

requireContext();

const url = '/stored_query/query/10/shares/';
overrideAjax(url, {
  recipientIds: [2],
  version: 0,
  canAddRecipients: true,
  users: [
    { id: 1, name: 'Alice' },
    { id: 2, name: 'Bob' },
  ],
});
overrideAjax(
  url,
  { recipientIds: [1], version: 1 },
  {
    method: 'PUT',
    body: { recipientIds: [1], version: 0 },
  }
);
overrideAjax('/stored_query/query/13/shares/', {
  recipientIds: [],
  version: 0,
  folderSharing: true,
});

function renderSharing(queryId: number, onVersionChange = jest.fn()): void {
  render(
    <LoadingContext.Provider
      value={(promise): void => {
        void promise;
      }}
    >
      <QuerySharingActions
        queryId={queryId}
        onVersionChange={onVersionChange}
      />
    </LoadingContext.Provider>
  );
}

test('shows existing recipients and can replace one through the user select', async () => {
  const onVersionChange = jest.fn();
  renderSharing(10, onVersionChange);
  expect(await screen.findByRole('cell', { name: 'Bob' })).toHaveTextContent(
    'Bob'
  );
  expect(screen.queryByRole('cell', { name: 'Alice' })).toBeNull();
  fireEvent.click(
    screen.getByRole('button', {
      name: queryText.removeQueryRecipient({ name: 'Bob' }),
    })
  );
  fireEvent.change(
    screen.getByRole('combobox', { name: queryText.addQueryRecipient() }),
    {
      target: { value: '1' },
    }
  );
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.saveQuerySharing() })
    );
  });
  expect(onVersionChange).toHaveBeenCalledWith(1);
  expect(screen.queryByRole('cell', { name: 'Bob' })).toBeNull();
  expect(screen.getByRole('cell', { name: 'Alice' })).toHaveTextContent(
    'Alice'
  );
});

test('explains inherited sharing in place of the recipient picker', async () => {
  renderSharing(13);
  expect(
    await screen.findByText(queryText.folderSharingManaged())
  ).toBeVisible();
  expect(
    screen.queryByRole('combobox', { name: queryText.addQueryRecipient() })
  ).toBeNull();
});
