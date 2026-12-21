import { screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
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
  jest.restoreAllMocks();
});

// [Security] Export collection roles with their permissions
test('exports roles as JSON', async () => {
  const download = jest
    .spyOn(filePicker, 'downloadFile')
    .mockResolvedValue(undefined);
  const { user } = mount(<Roles />);

  await user.click(screen.getByRole('button', { name: commonText.export() }));

  expect(download).toHaveBeenCalledTimes(1);
  const [name, data] = download.mock.calls[0]!;
  expect(name).toMatch(/^user roles - fish - .+\.json$/iu);
  expect(JSON.parse(String(data))).toEqual([reader, editor]);
});
