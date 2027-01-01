import { BasePreferences } from './BasePreferences';
import { syncCachedPreferences } from './cache';
import { globalPreferenceDefinitions } from './GlobalDefinitions';

export const globalPreferences = new BasePreferences({
  definitions: globalPreferenceDefinitions,
  values: {
    resourceName: 'GlobalPreferences',
    fetchUrl: '/context/global_resource/',
  },
  defaultValues: undefined,
  developmentGlobal: '_globalPreferences',
  syncChanges: true,
});

syncCachedPreferences('globalPreferences', globalPreferences);
globalPreferences.fetch().catch(console.error);
