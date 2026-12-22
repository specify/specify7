import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { Contexts } from '../../Core/Contexts';
import * as resourceViews from '../../Forms/ResourceView';
import * as initialContext from '../../InitialContext';
import { SystemConfigurationTool } from '../SystemConfigTool';

const collection = { id: 41, name: 'Fossils' };
const discipline = {
  id: 32,
  name: 'Paleontology',
  geographytreedef: null,
  taxontreedef: null,
  children: [collection],
};
const division = { id: 23, name: 'Research', children: [discipline] };
const institution = { id: 14, name: 'Museum', children: [division] };

overrideAjax('/context/all_system_config_data.json', institution);
requireContext();

afterEach(() => {
  jest.restoreAllMocks();
});

// [SystemConfigurationTool] Click a node to open its form
test.each([
  { table: 'Institution', node: institution },
  { table: 'Division', node: division },
  { table: 'Discipline', node: discipline },
  { table: 'Collection', node: collection },
])('opens the $table form', async ({ table, node }) => {
  // The hierarchy refreshes the data on mount.
  jest.spyOn(initialContext, 'load').mockResolvedValueOnce(institution);
  const form = jest
    .spyOn(resourceViews, 'ResourceView')
    .mockReturnValue(<div />);
  render(
    <MemoryRouter>
      <Contexts>
        <SystemConfigurationTool />
      </Contexts>
    </MemoryRouter>
  );

  const button = await screen.findByRole('button', {
    name: `${table} ${node.name}`,
  });
  expect(form).not.toHaveBeenCalled();

  // D3 needs event.view for dragging, but userEvent leaves it null.
  // eslint-disable-next-line testing-library/prefer-user-event
  fireEvent.click(button);

  expect(form.mock.calls[0]?.[0]).toMatchObject({
    dialog: 'modal',
    resource: { id: node.id, specifyTable: { name: table } },
  });
});
