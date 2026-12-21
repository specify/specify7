import { screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { testTime } from '../../../tests/testTime';
import type { IR } from '../../../utils/types';
import { localized } from '../../../utils/types';
import { Contexts } from '../../Core/Contexts';
import { addMissingFields } from '../../DataModel/addMissingFields';
import * as filePicker from '../../Molecules/FilePicker';
import * as permissions from '../../Permissions/helpers';
import { CollectionRoles } from '../CollectionComponents';
import type { Role } from '../Role';

requireContext();

const reader = {
  id: 1,
  name: localized('Reader'),
  description: localized('View agents'),
  policies: [{ resource: '/table/agent', actions: ['read'] }],
};
const editor = {
  id: 2,
  name: localized('Editor'),
  description: localized('Edit agents'),
  policies: [{ resource: '/table/agent', actions: ['read', 'update'] }],
};

function Roles(): JSX.Element {
  const getSetRoles = React.useState<IR<Role> | undefined>({
    1: reader,
    2: editor,
  });
  return (
    <MemoryRouter>
      <Contexts>
        <CollectionRoles
          collection={addMissingFields('Collection', {
            id: 1,
            collectionName: 'Fish',
          })}
          getSetRoles={getSetRoles}
        >
          {null}
        </CollectionRoles>
      </Contexts>
    </MemoryRouter>
  );
}

beforeEach(() => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(true);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

// [Security] Export collection roles with their permissions
test('exports roles as JSON', async () => {
  jest.useFakeTimers({ now: testTime, advanceTimers: true });
  const download = jest
    .spyOn(filePicker, 'downloadFile')
    .mockResolvedValue(undefined);
  const { user } = mount(<Roles />);

  await user.click(screen.getByRole('button', { name: commonText.export() }));

  expect(download).toHaveBeenCalledTimes(1);
  const [name, data] = download.mock.calls[0]!;
  expect(name).toBe(`User Roles - Fish - ${testTime.toDateString()}.json`);
  expect(JSON.parse(String(data))).toEqual([reader, editor]);
});

const curator = {
  name: 'Curator',
  description: 'Edit agents',
  policies: { '/table/agent': ['read', 'update'] },
};
const createRole = jest.fn(() => ({ ...curator, id: 8 }));
overrideAjax('/permissions/roles/1/', createRole, {
  method: 'POST',
  body: curator,
});

// [Security] Import a new role from a JSON file
test('imports a collection role', async () => {
  const { user } = mount(<Roles />);
  const file = new File(
    [JSON.stringify([{ ...editor, id: 99, name: 'Curator' }])],
    'roles.json',
    { type: 'application/json' }
  );

  await user.click(screen.getByRole('button', { name: commonText.import() }));
  const dialog = within(screen.getByRole('dialog'));
  await user.upload(
    dialog.getByLabelText(commonText.filePickerMessage()),
    file
  );
  expect(
    await dialog.findByRole('checkbox', { name: 'Curator' })
  ).toBeChecked();
  await user.click(dialog.getByRole('button', { name: commonText.import() }));

  expect(await screen.findByRole('link', { name: 'Curator' })).toHaveAttribute(
    'href',
    '/specify/security/collection/1/role/8/'
  );
  expect(createRole).toHaveBeenCalledTimes(1);
});
