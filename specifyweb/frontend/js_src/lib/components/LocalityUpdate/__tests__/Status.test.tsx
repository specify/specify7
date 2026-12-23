import { screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Contexts } from '../../Core/Contexts';
import { LocalityUpdateStatus } from '../Status';

requireContext();

overrideAjax('/locality_update_tool/localityset/status/task-1/', {
  taskstatus: 'SUCCEEDED',
  taskinfo: { recordsetid: 42, localities: [1], geocoorddetails: [] },
});
overrideAjax('/api/specify/recordset/42/', {
  id: 42,
  name: 'Updated localities',
  resource_uri: '/api/specify/recordset/42/',
});

// [LocalityUpdate] Check record set link after a successful update
test('shows the record set link', async () => {
  mount(
    <MemoryRouter>
      <Contexts>
        <LocalityUpdateStatus
          taskId="task-1"
          onClose={jest.fn()}
          onImport={jest.fn()}
        />
      </Contexts>
    </MemoryRouter>
  );

  const link = await screen.findByRole('link', {
    name: /updated localities/iu,
  });
  expect(link).toHaveAttribute('href', '/specify/record-set/42/');
  expect(link).toHaveAttribute('target', '_blank');
});
