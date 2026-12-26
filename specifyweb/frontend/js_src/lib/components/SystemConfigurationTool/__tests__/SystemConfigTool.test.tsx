import { fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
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

function renderTool(): {
  readonly form: jest.SpiedFunction<typeof resourceViews.ResourceView>;
  readonly load: jest.SpiedFunction<typeof initialContext.load>;
  readonly user: ReturnType<typeof mount>['user'];
} {
  // The hierarchy refreshes the data on mount.
  const load = jest
    .spyOn(initialContext, 'load')
    .mockResolvedValueOnce(institution);
  const form = jest
    .spyOn(resourceViews, 'ResourceView')
    .mockImplementation(({ onSaved }) => (
      <button type="button" onClick={onSaved}>
        {commonText.save()}
      </button>
    ));
  const { user } = mount(
    <MemoryRouter>
      <Contexts>
        <SystemConfigurationTool />
      </Contexts>
    </MemoryRouter>
  );

  return { form, load, user };
}

// [SystemConfigurationTool] Click a node to open its form
test.each([
  { table: 'Institution', node: institution },
  { table: 'Division', node: division },
  { table: 'Discipline', node: discipline },
  { table: 'Collection', node: collection },
])('opens the $table form', async ({ table, node }) => {
  const { form } = renderTool();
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

// [SystemConfigurationTool] Show the updated name after editing a node
test('refreshes the edited institution', async () => {
  const { form, load, user } = renderTool();
  const links = await screen.findAllByRole('link', { name: commonText.edit() });
  const url = `/specify/view/institution/${institution.id}/`;
  const edit = links.find((link) => link.getAttribute('href') === url);
  expect(form).not.toHaveBeenCalled();
  await user.click(edit!);

  const save = await screen.findByRole('button', { name: commonText.save() });
  expect(form.mock.calls[0]?.[0]).toMatchObject({
    dialog: 'modal',
    resource: { id: institution.id, specifyTable: { name: 'Institution' } },
  });
  load.mockResolvedValueOnce({ ...institution, name: 'City Museum' });
  await user.click(save);

  await expect(
    screen.findByRole('button', { name: 'Institution City Museum' })
  ).resolves.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Institution Museum' })
  ).not.toBeInTheDocument();
});

// [SystemConfigurationTool] Show the new division after saving
test('adds a division', async () => {
  const { form, load, user } = renderTool();
  const add = await screen.findByRole('button', { name: 'Add Division' });
  expect(form).not.toHaveBeenCalled();

  // Opening the form refreshes the hierarchy before saving.
  load.mockResolvedValueOnce(institution);
  await user.click(add);

  const save = await screen.findByRole('button', { name: commonText.save() });
  const resource = form.mock.calls[0]?.[0].resource;
  expect(resource?.specifyTable.name).toBe('Division');
  expect(resource?.isNew()).toBe(true);
  load.mockResolvedValueOnce({
    ...institution,
    children: [division, { id: 55, name: 'Education', children: [] }],
  });
  await user.click(save);

  await expect(
    screen.findByRole('button', { name: 'Division Education' })
  ).resolves.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: commonText.save() })
  ).not.toBeInTheDocument();
});
