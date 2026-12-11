import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { interactionsText } from '../../../localization/interactions';
import { queryText } from '../../../localization/query';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import * as ajaxModule from '../../../utils/ajax';
import { LoadingContext } from '../../Core/Contexts';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { QuerySharingActions } from '../Share';

requireContext();
const recipients = {
  recipientIds: [2],
  version: 0,
  collections: [
    {
      id: 1,
      name: 'Collection A',
      discipline: {
        id: 2,
        name: 'Discipline A',
        division: { id: 3, name: 'Division A' },
      },
      users: [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
        { id: 3, name: 'Carol' },
      ],
    },
  ],
  usersWithoutCollection: [{ id: 4, name: 'No collection user' }],
};
overrideAjax('/stored_query/query/10/shares/', recipients);
overrideAjax(
  '/stored_query/query/10/shares/',
  { recipientIds: [1, 2, 3, 4], version: 1 },
  { method: 'PUT', body: { recipientIds: [1, 2, 3, 4], version: 0 } }
);
overrideAjax(
  '/stored_query/query/10/shares/',
  {
    recipientIds: [],
    version: 1,
  },
  {
    method: 'DELETE',
  }
);
overrideAjax('/stored_query/query/11/shares/', {
  ...recipients,
  recipientIds: [],
});
overrideAjax('/stored_query/query/13/shares/', {
  ...recipients,
  recipientIds: [],
  folderSharing: true,
});
overrideAjax(
  '/stored_query/query/11/shares/',
  { recipientIds: [1, 2, 3, 4], version: 1 },
  { method: 'PUT', body: { recipientIds: [1, 2, 3, 4], version: 0 } }
);

afterEach(() => jest.restoreAllMocks());

async function renderActions(
  queryId = 10,
  onVersionChange: (version: number) => void = jest.fn()
): Promise<void> {
  await act(async () => {
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QuerySharingActions
            queryId={queryId}
            onVersionChange={onVersionChange}
          />
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
  });
}

const user = {
  click: async (element: HTMLElement): Promise<void> => {
    await act(async () => {
      fireEvent.click(element);
    });
  },
};

test('prevents individual sharing changes for folder-managed queries', async () => {
  await renderActions(13);
  expect(screen.getByText(queryText.folderSharingManaged())).toBeVisible();
  expect(
    screen.queryByRole('button', { name: queryText.shareQuery() })
  ).toBeNull();
  expect(
    screen.queryByRole('button', { name: queryText.revokeQuerySharing() })
  ).toBeNull();
});

test('owners without sharing permission can manage and revoke legacy grants', async () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  ajax
    .mockResolvedValueOnce({
      data: {
        recipientIds: [2],
        version: 5,
        canAddRecipients: false,
        collectionName: 'Plants',
        legacyRecipientIds: [2],
        collections: [{ users: [{ id: 2, name: 'Recipient' }] }],
        usersWithoutCollection: [],
      },
      status: 200,
      response: {} as Response,
    })
    .mockResolvedValueOnce({
      data: { recipientIds: [], version: 6 },
      status: 200,
      response: {} as Response,
    })
    .mockResolvedValueOnce({
      data: { recipientIds: [], version: 6 },
      status: 200,
      response: {} as Response,
    });
  const onVersionChange = jest.fn();
  await renderActions(12, onVersionChange);

  expect(
    screen.queryByRole('button', { name: queryText.shareQuery() })
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: queryText.manageQuerySharing() })
  ).toBeEnabled();
  await user.click(
    await screen.findByRole('button', { name: queryText.revokeQuerySharing() })
  );
  expect(
    screen.getByText(
      queryText.querySharingCollection({ collectionName: 'Plants' })
    )
  ).toBeVisible();
  expect(
    screen.getByText(queryText.revokeLegacyQuerySharingDescription())
  ).toBeVisible();
  const buttons = screen.getAllByRole('button', {
    name: queryText.revokeQuerySharing(),
  });
  await user.click(buttons[buttons.length - 1]);

  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: queryText.revokeQuerySharing() })
    ).not.toBeInTheDocument()
  );
  expect(ajax).toHaveBeenCalledWith(
    '/stored_query/query/12/shares/',
    expect.objectContaining({ method: 'DELETE' })
  );
  expect(ajax.mock.calls.some(([, options]) => options.method === 'PUT')).toBe(
    false
  );
  expect(onVersionChange).toHaveBeenCalledWith(6);
});

test('preselects recipients and preserves selection when returning from confirmation', async () => {
  await renderActions();
  const share = screen.getByRole('button', { name: queryText.shareQuery() });
  await waitFor(() => expect(share).toBeEnabled());
  await user.click(share);
  expect(await screen.findByRole('checkbox', { name: 'Bob' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Alice' })).not.toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: 'Alice' }));
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  expect(
    screen.getByText(queryText.confirmQuerySharingDescription())
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: commonText.cancel() }));
  expect(screen.getByRole('checkbox', { name: 'Alice' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Bob' })).toBeChecked();
});

test('displays a flat user list without collection hierarchy or collapsing', async () => {
  await renderActions();
  await user.click(
    await screen.findByRole('button', { name: queryText.shareQuery() })
  );
  expect(screen.getByRole('checkbox', { name: 'Alice' })).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'Bob' })).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'Carol' })).toBeVisible();
  expect(
    screen.getByRole('checkbox', { name: 'No collection user' })
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'collapse' })
  ).not.toBeInTheDocument();
  for (const label of ['Division A', 'Discipline A', 'Collection A']) {
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  }
});

test('supports range selection, select all, deselect all, and confirmed saving', async () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const onVersionChange = jest.fn();
  await renderActions(11, onVersionChange);
  expect(onVersionChange).not.toHaveBeenCalled();
  const share = screen.getByRole('button', { name: queryText.shareQuery() });
  await waitFor(() => expect(share).toBeEnabled());
  expect(
    screen.queryByRole('button', { name: queryText.revokeQuerySharing() })
  ).not.toBeInTheDocument();
  await user.click(share);
  await screen.findByRole('checkbox', { name: 'Alice' });
  await user.click(
    screen.getByRole('button', { name: interactionsText.deselectAll() })
  );
  fireEvent.click(screen.getByRole('checkbox', { name: 'Alice' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Carol' }), {
    shiftKey: true,
  });
  expect(screen.getByRole('checkbox', { name: 'Bob' })).toBeChecked();
  await user.click(
    screen.getByRole('button', { name: interactionsText.deselectAll() })
  );
  expect(screen.getByRole('checkbox', { name: 'Bob' })).not.toBeChecked();
  await user.click(
    screen.getByRole('button', { name: interactionsText.selectAll() })
  );
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  expect(ajax).not.toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ method: 'PUT' })
  );
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  await waitFor(() =>
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/query/11/shares/',
      expect.objectContaining({
        method: 'PUT',
        body: { recipientIds: [1, 2, 3, 4], version: 0 },
      })
    )
  );
  expect(
    await screen.findByRole('button', { name: queryText.revokeQuerySharing() })
  ).toBeVisible();
  expect(onVersionChange).toHaveBeenCalledTimes(1);
  expect(onVersionChange).toHaveBeenCalledWith(1);
});

test('revocation requires confirmation and hides the action after success', async () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const onVersionChange = jest.fn((version: number) => {
    expect(version).toBe(1);
    expect(ajax).toHaveBeenCalledTimes(2);
  });
  await renderActions(10, onVersionChange);
  await user.click(
    await screen.findByRole('button', { name: queryText.revokeQuerySharing() })
  );
  expect(
    screen.getByText(queryText.revokeQuerySharingDescription())
  ).toBeVisible();
  expect(ajax).not.toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ method: 'DELETE' })
  );
  expect(onVersionChange).not.toHaveBeenCalled();
  const buttons = screen.getAllByRole('button', {
    name: queryText.revokeQuerySharing(),
  });
  ajax.mockResolvedValueOnce({
    data: { recipientIds: [], version: 1 },
    status: 200,
    response: {} as Response,
  });
  let releaseRefresh: (() => void) | undefined;
  const refreshGate = new Promise<void>((resolve) => {
    releaseRefresh = resolve;
  });
  ajax.mockImplementationOnce(async () => {
    await refreshGate;
    return {
      data: { ...recipients, recipientIds: [], version: 1 },
      status: 200,
      response: {} as Response,
    };
  });
  await user.click(buttons[buttons.length - 1]);
  await waitFor(() =>
    expect(
      screen.getAllByRole('button', { name: queryText.revokeQuerySharing() })
    ).toHaveLength(1)
  );
  expect(
    screen.getByText(queryText.revokeQuerySharingDescription())
  ).toBeVisible();
  expect(ajax).toHaveBeenCalledTimes(3);
  releaseRefresh?.();
  await waitFor(() =>
    expect(
      screen.queryByText(queryText.revokeQuerySharingDescription())
    ).not.toBeInTheDocument()
  );
  expect(ajax).toHaveBeenCalledWith(
    '/stored_query/query/10/shares/',
    expect.objectContaining({
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    })
  );
  expect(onVersionChange).toHaveBeenCalledTimes(1);
  expect(onVersionChange).toHaveBeenCalledWith(1);
});

test('reloads recipients and version after a conflict before allowing another save', async () => {
  const ajax = jest.spyOn(ajaxModule, 'ajax');
  const onVersionChange = jest.fn();
  await renderActions(10, onVersionChange);
  await user.click(
    screen.getByRole('button', { name: queryText.shareQuery() })
  );
  await user.click(screen.getByRole('checkbox', { name: 'Alice' }));
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  ajax.mockResolvedValueOnce({
    data: 'out of date',
    status: 409,
    response: {} as Response,
  });
  ajax.mockResolvedValueOnce({
    data: { ...recipients, recipientIds: [3], version: 7 },
    status: 200,
    response: {} as Response,
  });

  await user.click(screen.getByRole('button', { name: commonText.save() }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    formsText.saveConflict()
  );
  expect(onVersionChange).not.toHaveBeenCalled();
  expect(screen.getByRole('checkbox', { name: 'Alice' })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Bob' })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Carol' })).toBeChecked();
  expect(ajax).toHaveBeenCalledWith(
    '/stored_query/query/10/shares/',
    expect.objectContaining({
      method: 'PUT',
      body: { recipientIds: [2, 1], version: 0 },
      expectedErrors: [409],
    })
  );

  ajax.mockResolvedValueOnce({
    data: { recipientIds: [3], version: 8 },
    status: 200,
    response: {} as Response,
  });
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  await user.click(screen.getByRole('button', { name: commonText.save() }));
  expect(ajax).toHaveBeenLastCalledWith(
    '/stored_query/query/10/shares/',
    expect.objectContaining({
      method: 'PUT',
      body: { recipientIds: [3], version: 7 },
    })
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(onVersionChange).toHaveBeenCalledTimes(1);
  expect(onVersionChange).toHaveBeenCalledWith(8);
});
