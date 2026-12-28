import { act, screen, within } from '@testing-library/react';
import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { mount } from '../../../tests/reactUtils';
import { ping } from '../../../utils/ajax/ping';
import {
  NOTIFICATION_TOAST_DURATION,
  SetToastsContext,
  Toasts,
} from '../../Errors/Toasts';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { Notifications } from '../Notifications';
import {
  getNotificationHeading,
  notificationRenderers,
  type GenericNotification,
} from '../NotificationRenderers';
import { useNotificationsFetch } from '../hooks';

jest.mock('../hooks');
jest.mock('../../../utils/ajax/ping');

const mockedUseNotificationsFetch = jest.mocked(useNotificationsFetch);
const mockedPing = jest.mocked(ping);

const makeNotification = (
  messageId: string,
  type: string,
  file: string
): GenericNotification => ({
  messageId,
  read: false,
  timestamp: `2023-09-19T01:22:0${messageId}`,
  type,
  payload: { file: file as LocalizedString },
});

afterEach(() => {
  mockedUseNotificationsFetch.mockReset();
});

test('unknown notification types use the generic heading', () => {
  expect(getNotificationHeading(makeNotification('1', '__proto__', ''))).toBe(
    'Notifications'
  );
});

test.each([
  ['dwca-export-complete', 'unavailable', /unavailable or unconfigured/],
  ['query-export-to-csv-complete', 'protected', /temporary read tokens/],
  ['feed-item-updated', 'unavailable', /unavailable or unconfigured/],
])(
  'shows attachment URL warnings in %s notifications',
  (type, warning, text) => {
    const notification = makeNotification('1', type, 'export.zip');
    const view = mount(
      <>
        {notificationRenderers[type]?.({
          ...notification,
          payload: {
            ...notification.payload,
            attachmentUrlWarning: warning as LocalizedString,
          },
        })}
      </>
    );
    expect(view.getByText(text)).toBeInTheDocument();
    expect(view.getByRole('link')).toBeInTheDocument();
  }
);

// [Notifications] Show the download link after a backup
test('shows the completed backup and download link', async () => {
  mockedUseNotificationsFetch.mockReturnValue({
    notifications: [
      makeNotification('1', 'backup-succeeded', 'my backup.sql.gz'),
    ],
    setNotifications: jest.fn(),
  });
  const view = mount(
    <UnloadProtectsContext.Provider value={[]}>
      <Toasts>
        <Notifications isCollapsed />
      </Toasts>
    </UnloadProtectsContext.Provider>
  );

  await view.user.click(
    screen.getByRole('button', { name: 'Notifications: 1' })
  );
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('Database backup completed.');
  const link = within(dialog).getByRole('link', { name: 'Download' });
  expect(link).toHaveAttribute('download');
  expect(link).toHaveAttribute('href', '/static/depository/my%20backup.sql.gz');
});

function NotificationToastHarness(): null {
  const setToasts = React.useContext(SetToastsContext);
  React.useEffect(() => {
    setToasts([
      {
        type: 'Notification',
        messageId: 'timed',
        message: 'Timed notification' as LocalizedString,
        onClick: jest.fn(),
        onDismiss: jest.fn(),
      },
    ]);
  }, [setToasts]);
  return null;
}

test('notification toasts disappear after ten seconds', () => {
  jest.useFakeTimers();
  try {
    const view = mount(
      <Toasts>
        <NotificationToastHarness />
      </Toasts>
    );
    const toast = view.getByRole('button', { name: /Timed notification/i });
    expect(
      toast.parentElement?.querySelector('.notification-toast-progress')
    ).toHaveStyle({ animationPlayState: 'running' });

    act(() => jest.advanceTimersByTime(NOTIFICATION_TOAST_DURATION - 1));
    expect(toast).toBeInTheDocument();
    act(() => jest.advanceTimersByTime(1));
    expect(
      view.queryByRole('button', { name: /Timed notification/i })
    ).not.toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

test('notification toast headings are announced', async () => {
  const view = mount(
    <Toasts>
      <NotificationToastHarness />
    </Toasts>
  );
  const liveRegion = view.container.querySelector('[aria-live="polite"]');
  expect(liveRegion).toBeInTheDocument();
  expect(liveRegion).toHaveTextContent('Timed notification');
  expect(
    view.getByRole('button', { name: /Timed notification/i })
  ).not.toHaveAttribute('aria-live');
  expect(view.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  await view.user.click(view.getByRole('button', { name: 'Dismiss' }));
  expect(liveRegion).toBeInTheDocument();
});

test('new notification toasts open the dialog with current notifications', async () => {
  mockedPing.mockResolvedValue(200);
  let handleIncoming:
    | ((notifications: readonly GenericNotification[]) => void)
    | undefined;

  mockedUseNotificationsFetch.mockImplementation(({ onNewNotifications }) => {
    const [notifications, setNotifications] = React.useState<
      readonly GenericNotification[] | undefined
    >([]);
    handleIncoming = (incomingNotifications): void => {
      onNewNotifications?.(incomingNotifications);
      setNotifications(incomingNotifications);
    };
    return { notifications, setNotifications };
  });

  const view = mount(
    <UnloadProtectsContext.Provider value={[]}>
      <Toasts>
        <Notifications isCollapsed />
      </Toasts>
    </UnloadProtectsContext.Provider>
  );
  const dwca = makeNotification('1', 'dwca-export-complete', 'export.zip');
  const csv = makeNotification(
    '2',
    'query-export-to-csv-complete',
    'query.csv'
  );
  const kml = makeNotification(
    '3',
    'query-export-to-kml-complete',
    'query.kml'
  );
  act(() => {
    handleIncoming?.([csv, dwca, kml]);
  });

  const csvToast = view.getByRole('button', {
    name: /Query export to CSV completed/i,
  });
  expect(csvToast).not.toHaveAttribute('aria-live');
  expect(csvToast.parentElement).toHaveClass(
    'bg-gray-100',
    'hover:bg-gray-200',
    'dark:bg-neutral-800'
  );
  expect(csvToast).toHaveClass(
    '!text-black',
    'hover:!text-black',
    'dark:!text-gray-100',
    'dark:hover:!text-gray-100'
  );
  expect(csvToast.querySelector('svg')?.parentElement).toHaveClass(
    'text-brand-300',
    'dark:text-brand-400'
  );
  const dwcaToast = view.getByRole('button', {
    name: /DwCA export completed/i,
  });
  expect(
    view.getByRole('button', { name: /Query export to KML completed/i })
  ).toBeInTheDocument();
  await view.user.click(
    within(dwcaToast.parentElement ?? dwcaToast).getByRole('button', {
      name: 'Dismiss',
    })
  );
  expect(
    view.queryByRole('button', { name: /DwCA export completed/i })
  ).not.toBeInTheDocument();

  await view.user.click(csvToast);

  const dialog = view.getByRole('dialog');
  expect(dialog).toHaveTextContent('Query export to CSV completed.');
  expect(dialog).toHaveTextContent('DwCA export completed.');
  await view.user.click(
    within(dialog).getAllByRole('button', { name: 'Delete' })[2]!
  );
  expect(
    view.queryByRole('button', { name: /Query export to KML completed/i })
  ).not.toBeInTheDocument();
  expect(
    within(dialog).getAllByRole('link', { name: 'Download' })
  ).toHaveLength(2);
});
