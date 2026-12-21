import { BasePreferences } from './BasePreferences';
import { syncCachedPreferences } from './cache';
import { userPreferenceDefinitions } from './UserDefinitions';

export const userPreferences = new BasePreferences({
  definitions: userPreferenceDefinitions,
  values: {
    resourceName: 'UserPreferences',
    fetchUrl: '/context/user_resource/',
  },
  defaultValues: {
    resourceName: 'DefaultUserPreferences',
    fetchUrl: '/context/app.resource',
  },
  developmentGlobal: '_userPreferences',
  syncChanges: true,
});

syncCachedPreferences('userPreferences', userPreferences);
userPreferences.fetch().catch(console.error);
