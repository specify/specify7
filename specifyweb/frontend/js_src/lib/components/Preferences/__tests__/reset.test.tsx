import type { queries } from '@testing-library/react';
import React from 'react';

import { commonText } from '../../../localization/common';
import { specifyNetworkText } from '../../../localization/specifyNetwork';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { ReadOnlyContext } from '../../Core/Contexts';
import * as permissions from '../../Permissions/helpers';
import { BasePreferences } from '../BasePreferences';
import { collectionPreferenceDefinitions } from '../CollectionDefinitions';
import { collectionPreferences } from '../collectionPreferences';
import { PreferencesContent } from '../index';
import { filterPreferences } from '../search';

requireContext();

afterEach(() => {
  jest.restoreAllMocks();
});

function mountEditor({
  query = '',
  readOnly = false,
  protectOrganization = false,
} = {}): ReturnType<typeof mount<typeof queries>> & {
  readonly preferences: BasePreferences<typeof collectionPreferenceDefinitions>;
} {
  const preferences = new BasePreferences({
    definitions: collectionPreferenceDefinitions,
    values: { fetchUrl: '', resourceName: 'CollectionPreferences' },
    defaultValues: undefined,
    developmentGlobal: '_testCollectionPreferences',
    syncChanges: false,
  });
  preferences.setRaw({
    statistics: {
      specifyNetwork: {
        publishingOrganization: 'organization',
        collectionKey: 'dataset',
      },
    },
  });
  const { statistics } = collectionPreferenceDefinitions;
  const { specifyNetwork } = statistics.subCategories;
  const group = {
    title: specifyNetwork.title,
    items: Object.entries(specifyNetwork.items).map(([key, item]) =>
      key === 'publishingOrganization' && protectOrganization
        ? ([key, { ...item, visible: 'protected' }] as const)
        : ([key, item] as const)
    ),
  };
  const definitions = filterPreferences(
    [
      [
        'statistics',
        { title: statistics.title, subCategories: [['specifyNetwork', group]] },
      ],
    ],
    query
  );
  const view = mount(
    <collectionPreferences.Context.Provider value={preferences}>
      <ReadOnlyContext.Provider value={readOnly}>
        <PreferencesContent definitions={definitions} prefType="collection" />
      </ReadOnlyContext.Provider>
    </collectionPreferences.Context.Provider>
  );
  return { ...view, preferences };
}

const reset = {
  name: `${commonText.reset()} ${specifyNetworkText.specifyNetwork()}`,
};

test('reset clears a matching optional value only in the scoped editor', async () => {
  const set = jest.spyOn(collectionPreferences, 'set');
  const { getByRole, preferences, user } = mountEditor({
    query: specifyNetworkText.collectionKey(),
  });
  expect(getByRole('textbox')).toHaveValue('dataset');
  await user.click(getByRole('button', reset));

  expect(getByRole('textbox')).toHaveValue('');
  expect(
    preferences.get('statistics', 'specifyNetwork', 'collectionKey')
  ).toBeUndefined();
  expect(
    preferences.get('statistics', 'specifyNetwork', 'publishingOrganization')
  ).toBe('organization');
  expect(set).not.toHaveBeenCalled();
});

test('reset skips protected settings in an editable group', async () => {
  jest.spyOn(permissions, 'hasPermission').mockReturnValue(false);
  const { getByRole, preferences, user } = mountEditor({
    protectOrganization: true,
  });
  await user.click(getByRole('button', reset));

  expect(
    preferences.get('statistics', 'specifyNetwork', 'publishingOrganization')
  ).toBe('organization');
  expect(
    preferences.get('statistics', 'specifyNetwork', 'collectionKey')
  ).toBeUndefined();
});

test('a read-only editor offers no reset action', () => {
  const { getAllByRole, queryByRole } = mountEditor({ readOnly: true });
  expect(queryByRole('button', reset)).not.toBeInTheDocument();
  getAllByRole('textbox').forEach((input) =>
    expect(input).toHaveAttribute('readonly')
  );
});
