import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { overrideAjax } from '../../../tests/ajax';
import { mount } from '../../../tests/reactUtils';
import { commonText } from '../../../localization/common';
import { notificationsText } from '../../../localization/notifications';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { OverlayContext } from '../../Router/Router';
import { BackupDatabaseOverlay } from '../BackupDatabase';

const downloadUrl = '/api/backup/download/';

overrideAjax('/api/backup/previous/', {
  exists: true,
  url: downloadUrl,
  filename: 'backup.sql.gz',
  size: 1_500_000,
  last_modified: '2026-12-17T10:00:00Z',
});

const renderOverlay = () =>
  mount(
    <MemoryRouter initialEntries={['/specify/overlay/backup-database/']}>
      <UnloadProtectsContext.Provider value={[]}>
        <OverlayContext.Provider value={jest.fn()}>
          <Routes>
            <Route
              path="/specify/overlay/backup-database/"
              element={<BackupDatabaseOverlay />}
            />
            <Route
              path="/specify/overlay/backup-status/:taskId/"
              element={<BackupStatus />}
            />
          </Routes>
        </OverlayContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );

function BackupStatus(): JSX.Element {
  return <div>{useLocation().pathname}</div>;
}

overrideAjax('/api/backup/start/', { taskid: 'task-123' }, { method: 'POST' });

// [Toolbar] Show previous backup details
test('shows previous backup details', async () => {
  const { findByText, getByRole, unmount } = renderOverlay();

  expect(await findByText('backup.sql.gz')).toBeInTheDocument();
  expect(await findByText('(1.50 MB)', { exact: false })).toBeInTheDocument();
  expect(
    await findByText(/This backup was created on 2026-12-17/)
  ).toBeInTheDocument();
  expect(
    getByRole('button', { name: notificationsText.download() })
  ).toBeInTheDocument();
  expect(getByRole('button', { name: commonText.new() })).toBeInTheDocument();

  unmount();
});

test('downloads the previous backup from the URL returned by the API', async () => {
  // jsdom supports same-document navigation, so start one fragment away.
  const originalUrl = window.location.href;
  window.history.replaceState(null, '', `${downloadUrl}#before-download`);
  const { findByRole, user, unmount } = renderOverlay();
  try {
    await user.click(
      await findByRole('button', { name: notificationsText.download() })
    );
    expect(window.location.href).toBe(new URL(downloadUrl, originalUrl).href);
  } finally {
    unmount();
    window.history.replaceState(null, '', originalUrl);
  }
});

// [Toolbar] Start a new backup
test('starts a new backup', async () => {
  const { findByText, getByRole, user, unmount } = renderOverlay();

  await user.click(getByRole('button', { name: commonText.new() }));

  expect(
    await findByText('/specify/overlay/backup-status/task-123/')
  ).toBeInTheDocument();

  unmount();
});
