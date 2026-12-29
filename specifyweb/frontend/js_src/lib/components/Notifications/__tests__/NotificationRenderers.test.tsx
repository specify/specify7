import { render } from '@testing-library/react';
import React from 'react';

import { requireContext } from '../../../tests/helpers';
import { exportsForTests } from '../hooks';
import {
  getNotificationHeading,
  notificationRenderers,
} from '../NotificationRenderers';

requireContext();

function expectBulkDeleteMessage(
  type: 'bulk-delete-started' | 'bulk-delete-succeeded' | 'bulk-delete-failed',
  expected: string,
  count?: unknown
): void {
  const message = {
    message_id: '1',
    timestamp: '2026-12-24T00:00:00Z',
    read: false,
    type,
    table: 'CollectionObject',
    count,
  };
  const [notification] = exportsForTests.mergeAndSortNotifications(undefined, [
    message,
  ]);
  const { container } = render(
    <>{notificationRenderers[notification.type](notification)}</>
  );
  expect(container).toHaveTextContent(expected);
  expect(getNotificationHeading(notification)).toBe(expected);
}

// [Notifications] Use the table label even when the record count is unknown
test('names the table when a bulk delete starts', () => {
  expectBulkDeleteMessage(
    'bulk-delete-started',
    'Bulk delete has started in the background for Collection Object.'
  );
});

test('reports a failed bulk delete without assuming a record count', () => {
  expectBulkDeleteMessage(
    'bulk-delete-failed',
    'Bulk delete failed for Collection Object.'
  );
});

// [Notifications] Display the count from a completed bulk delete
test.each([
  { count: 0, expected: '0 Collection Object records' },
  { count: 1, expected: '1 Collection Object record' },
  { count: '012', expected: '12 Collection Object records' },
])('shows the bulk delete count for $count', ({ count, expected }) => {
  expectBulkDeleteMessage(
    'bulk-delete-succeeded',
    `Bulk delete of ${expected} has completed.`,
    count
  );
});

const fractionalCount = 1.5;
test.each([
  undefined,
  null,
  '',
  '12x',
  -1,
  fractionalCount,
  Number.MAX_SAFE_INTEGER + 1,
])('omits an invalid bulk delete count of %p', (count) => {
  expectBulkDeleteMessage(
    'bulk-delete-succeeded',
    'Bulk delete completed for Collection Object.',
    count
  );
});
