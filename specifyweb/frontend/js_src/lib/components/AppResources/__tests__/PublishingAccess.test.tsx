import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act } from '@testing-library/react';

import { userText } from '../../../localization/user';
import { mainText } from '../../../localization/main';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { TestComponentWrapperRouter } from '../../../tests/utils';
import { addMissingFields } from '../../DataModel/addMissingFields';
import { userInformation } from '../../InitialContext/userInformation';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { AppResourceEditor } from '../Editor';
import { AppResourceView } from '../EditorWrapper';
import {
  defaultAppResourceFilters,
  filterAppResources,
} from '../filtersHelpers';
import { testAppResources } from './testAppResources';

requireContext();

test.each([
  ['ExportFeed', 'text/xml'],
  ['Definition', 'application/vnd.specify.dwca+xml'],
])('hides and blocks the editor for %s for non-admins', (name, mimeType) => {
  const isAdmin = userInformation.isadmin;
  Object.assign(userInformation, { isadmin: false });
  try {
    const resource = addMissingFields('SpAppResource', { name, mimeType });
    const resources = {
      ...testAppResources,
      appResources: [...testAppResources.appResources, resource],
    };
    expect(
      filterAppResources(resources, defaultAppResourceFilters).appResources
    ).not.toContain(resource);

    const { getByRole, queryByText } = mount(
      <MemoryRouter>
        <UnloadProtectsContext.Provider value={[]}>
          <AppResourceEditor
            directory={testAppResources.directories[0]}
            initialData={undefined}
            resource={resource}
            onClone={undefined}
            onDeleted={undefined}
            onSaved={jest.fn()}
          >
            {() => <span>Editor content</span>}
          </AppResourceEditor>
        </UnloadProtectsContext.Provider>
      </MemoryRouter>
    );
    expect(
      getByRole('heading', { name: userText.permissionDeniedError() })
    ).toBeInTheDocument();
    expect(queryByText('Editor content')).not.toBeInTheDocument();
  } finally {
    Object.assign(userInformation, { isadmin: isAdmin });
  }
});

test('direct navigation to an unavailable resource does not open a new editor', async () => {
  const { getByRole } = mount(
    <TestComponentWrapperRouter
      context={{ getSet: [testAppResources, jest.fn()] }}
      initialEntries={['/resources/app-resource/99999999/']}
      path="resources/app-resource/:id/*"
    >
      <UnloadProtectsContext.Provider value={[]}>
        <AppResourceView />
      </UnloadProtectsContext.Provider>
    </TestComponentWrapperRouter>
  );
  expect(
    getByRole('heading', { name: mainText.pageNotFound() })
  ).toBeInTheDocument();
  await act(async () => undefined);
});
