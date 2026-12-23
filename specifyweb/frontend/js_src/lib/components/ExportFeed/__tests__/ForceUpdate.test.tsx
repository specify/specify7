import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { headerText } from '../../../localization/header';
import { userText } from '../../../localization/user';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { userInformation } from '../../InitialContext/userInformation';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { ForceUpdateFeedOverlay } from '../ForceUpdate';

requireContext();

test('direct navigation only presents the update action to institution admins', () => {
  const isAdmin = userInformation.isadmin;
  try {
    Object.assign(userInformation, { isadmin: false });
    const overlay = () => (
      <MemoryRouter>
        <UnloadProtectsContext.Provider value={[]}>
          <ForceUpdateFeedOverlay />
        </UnloadProtectsContext.Provider>
      </MemoryRouter>
    );
    const view = mount(overlay());
    expect(
      view.getByRole('heading', { name: userText.permissionDeniedError() })
    ).toBeInTheDocument();
    expect(
      view.queryByRole('button', { name: commonText.update() })
    ).not.toBeInTheDocument();

    Object.assign(userInformation, { isadmin: true });
    view.rerender(overlay());
    expect(
      view.getByRole('heading', {
        name: headerText.updateExportFeedConfirmation(),
      })
    ).toBeInTheDocument();
    expect(
      view.getByRole('button', { name: commonText.update() })
    ).toBeInTheDocument();
  } finally {
    Object.assign(userInformation, { isadmin: isAdmin });
  }
});
