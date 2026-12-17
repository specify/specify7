import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { overrideAjax } from '../../../tests/ajax';
import { mount } from '../../../tests/reactUtils';
import { commonText } from '../../../localization/common';
import { notificationsText } from '../../../localization/notifications';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { OverlayContext } from '../../Router/Router';
import { BackupDatabaseOverlay } from '../BackupDatabase';

overrideAjax('/api/backup/previous/', {
  exists: true,
  url: '/api/backup/download/test/',
  filename: 'backup.sql.gz',
  size: 1_500_000,
  last_modified: '2026-12-17T10:00:00Z',
});

const renderOverlay = () =>
  mount(
    <MemoryRouter initialEntries={['/specify/overlay/backup-database/']}>
      <UnloadProtectsContext.Provider value={[]}>
        <OverlayContext.Provider value={jest.fn()}>
          <BackupDatabaseOverlay />
        </OverlayContext.Provider>
      </UnloadProtectsContext.Provider>
    </MemoryRouter>
  );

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
  expect(
    getByRole('button', { name: commonText.new() })
  ).toBeInTheDocument();

  unmount();
});
