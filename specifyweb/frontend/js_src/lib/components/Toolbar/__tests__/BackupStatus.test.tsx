import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { backupText } from '../../../localization/backup';
import { notificationsText } from '../../../localization/notifications';
import { overrideAjax } from '../../../tests/ajax';
import { mount } from '../../../tests/reactUtils';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { BackupStatus } from '../BackupStatus';

const completed = {
  taskstatus: 'SUCCEEDED',
  taskprogress: { total: 1, current: 1 },
};

overrideAjax('/api/backup/status/current/', {
  ...completed,
  download_available: true,
});
overrideAjax('/api/backup/status/replaced/', {
  ...completed,
  download_available: false,
});

const renderStatus = (taskId: string) =>
  mount(
    <MemoryRouter>
      <UnloadProtectsContext.Provider value={[]}>
        <BackupStatus taskId={taskId} onClose={jest.fn()} />
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );

test('offers the completed task archive when available', async () => {
  const { findByText, getByRole, unmount } = renderStatus('current');
  expect(await findByText(backupText.completed())).toBeInTheDocument();
  expect(
    getByRole('button', { name: notificationsText.download() })
  ).toBeInTheDocument();
  unmount();
});

test('shows success without a download when the archive was replaced', async () => {
  const { findByText, getByText, queryByRole, unmount } =
    renderStatus('replaced');
  expect(await findByText(backupText.completed())).toBeInTheDocument();
  expect(getByText(backupText.archiveUnavailable())).toBeInTheDocument();
  expect(
    queryByRole('button', { name: notificationsText.download() })
  ).toBeNull();
  unmount();
});
