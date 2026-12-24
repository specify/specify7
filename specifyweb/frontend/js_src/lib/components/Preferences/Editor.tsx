import React from 'react';

import { useLiveState } from '../../hooks/useLiveState';
import type { AppResourceTabProps } from '../AppResources/TabDefinitions';
import type { PreferenceType } from '../Preferences';
import { PreferencesPanel } from '../Preferences';
import { BasePreferences } from '../Preferences/BasePreferences';
import { userPreferenceDefinitions } from '../Preferences/UserDefinitions';
import { userPreferences } from '../Preferences/userPreferences';
import { collectionPreferenceDefinitions } from './CollectionDefinitions';
import { collectionPreferences } from './collectionPreferences';
import { globalPreferenceDefinitions } from './GlobalDefinitions';
import { globalPreferences } from './globalPreferences';
import type { GenericPreferences } from './types';

type EditorDependencies = Pick<AppResourceTabProps, 'data' | 'onChange'>;

type PreferencesEditorConfig<DEFINITIONS extends GenericPreferences> = {
  readonly definitions: DEFINITIONS;
  readonly Context: BasePreferences<DEFINITIONS>['Context'];
  readonly resourceName: string;
  readonly fetchUrl: string;
  readonly developmentGlobal: string;
  readonly prefType?: PreferenceType;
  readonly dependencyResolver?: (
    inputs: EditorDependencies
  ) => React.DependencyList;
};

const defaultDependencyResolver = ({ onChange }: EditorDependencies) => [
  onChange,
];

function createPreferencesEditor<DEFINITIONS extends GenericPreferences>(
  config: PreferencesEditorConfig<DEFINITIONS>
) {
  const {
    definitions,
    Context,
    resourceName,
    fetchUrl,
    developmentGlobal,
    prefType,
    dependencyResolver = defaultDependencyResolver,
  } = config;

  return function PreferencesEditor({
    data,
    onChange,
  }: AppResourceTabProps): JSX.Element {
    const dependencies = dependencyResolver({ data, onChange });

    const [preferencesInstance] = useLiveState<BasePreferences<DEFINITIONS>>(
      React.useCallback(() => {
        const preferences = new BasePreferences<DEFINITIONS>({
          definitions,
          values: {
            resourceName,
            fetchUrl,
          },
          defaultValues: undefined,
          developmentGlobal,
          syncChanges: false,
        });

        preferences.setRaw(
          JSON.parse(data === null || data.length === 0 ? '{}' : data)
        );

        preferences.events.on('update', () =>
          onChange(JSON.stringify(preferences.getRaw()))
        );

        return preferences;
      }, dependencies)
    );

    const Provider = Context.Provider;
    return (
      <Provider value={preferencesInstance}>
        <PreferencesPanel prefType={prefType} />
      </Provider>
    );
  };
}

export const UserPreferencesEditor = createPreferencesEditor({
  definitions: userPreferenceDefinitions,
  Context: userPreferences.Context,
  resourceName: 'UserPreferences',
  fetchUrl: '/context/user_resource/',
  developmentGlobal: 'editingUserPreferences',
  dependencyResolver: ({ onChange }) => [onChange],
});

export const CollectionPreferencesEditor = createPreferencesEditor({
  definitions: collectionPreferenceDefinitions,
  Context: collectionPreferences.Context,
  resourceName: 'CollectionPreferences',
  fetchUrl: '/context/collection_resource/',
  developmentGlobal: 'editingCollectionPreferences',
  prefType: 'collection',
  dependencyResolver: ({ data, onChange }) => [data, onChange],
});

export const GlobalPreferencesEditor = createPreferencesEditor({
  definitions: globalPreferenceDefinitions,
  Context: globalPreferences.Context,
  resourceName: 'GlobalPreferences',
  fetchUrl: '/context/global_resource/',
  developmentGlobal: 'editingGlobalPreferences',
  prefType: 'global',
  dependencyResolver: ({ data, onChange }) => [data, onChange],
});
