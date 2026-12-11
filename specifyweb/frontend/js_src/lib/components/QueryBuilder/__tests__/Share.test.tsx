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

test('shows existing recipients and can replace one through search', async () => {
  const onVersionChange = jest.fn();
  renderSharing(10, onVersionChange);
  expect(await screen.findByRole('listitem')).toHaveTextContent('Bob');
  expect(screen.queryByText('Alice')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', {
      name: queryText.removeQueryRecipient({ name: 'Bob' }),
    })
  );
  fireEvent.change(
    screen.getByRole('textbox', { name: queryText.searchQueryRecipients() }),
    {
      target: { value: 'ali' },
    }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Alice' }));
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.saveQuerySharing() })
    );
  });
  expect(onVersionChange).toHaveBeenCalledWith(1);
  expect(screen.queryByText('Bob')).toBeNull();
  expect(screen.getByRole('listitem')).toHaveTextContent('Alice');
});

test('explains inherited sharing in place of the recipient picker', async () => {
  renderSharing(13);
  expect(
    await screen.findByText(queryText.folderSharingManaged())
  ).toBeVisible();
  expect(
    screen.queryByRole('textbox', { name: queryText.searchQueryRecipients() })
  ).toBeNull();
});
