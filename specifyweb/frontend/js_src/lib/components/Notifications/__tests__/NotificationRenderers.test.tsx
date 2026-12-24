import { render } from '@testing-library/react';
import React from 'react';

import { requireContext } from '../../../tests/helpers';
import { exportsForTests } from '../hooks';
import { notificationRenderers } from '../NotificationRenderers';

requireContext();

function renderBulkDeleteSuccess(count: unknown): HTMLElement {
  const message = {
    message_id: '1',
    timestamp: '2026-12-24T00:00:00Z',
    read: false,
    type: 'bulk-delete-succeeded',
    table: 'CollectionObject',
    count,
  };
  const [notification] = exportsForTests.mergeAndSortNotifications(undefined, [
    message,
  ]);
  return render(<>{notificationRenderers[notification.type](notification)}</>)
    .container;
}

// [Notifications] Display the count from a completed bulk delete
test.each([
  { count: 0, expected: '0 Collection Object records' },
  { count: 1, expected: '1 Collection Object record' },
  { count: '012', expected: '12 Collection Object records' },
])('shows the bulk delete count for $count', ({ count, expected }) => {
  expect(renderBulkDeleteSuccess(count)).toHaveTextContent(
    `Bulk delete of ${expected} has completed.`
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
  expect(renderBulkDeleteSuccess(count)).toHaveTextContent(
    'Bulk delete completed for Collection Object.'
  );
});
