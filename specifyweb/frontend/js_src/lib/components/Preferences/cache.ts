import _ from 'underscore';

import { cacheEvents, getCache, setCache } from '../../utils/cache';
import { SECOND } from '../Atoms/timeUnits';
import type { BasePreferences, PartialPreferences } from './BasePreferences';
import type { globalPreferenceDefinitions } from './GlobalDefinitions';
import type { userPreferenceDefinitions } from './UserDefinitions';

type Definitions =
  | typeof globalPreferenceDefinitions
  | typeof userPreferenceDefinitions;
type Preferences = Pick<
  BasePreferences<Definitions>,
  'events' | 'getDefaults' | 'getRaw' | 'setDefaults' | 'setRaw'
>;
type Values = PartialPreferences<Definitions>;
const cacheDelaySeconds = 5;

/** Accounts and collections share the cache. It can revoke sharing, never grant it. */
function fromCache(cached: Values, active: Values): Values {
  const current = active.general?.telemetry;
  const incoming = cached.general?.telemetry;
  if (current === undefined && incoming === undefined)
    return { ...cached, general: cached.general && { ...cached.general } };

  const usageOff = current?.usage === false || incoming?.usage === false;
  const organizationOff =
    current?.organization === false || incoming?.organization === false;
  const telemetry = {
    ...incoming,
    ...current,
    usage: usageOff ? false : undefined,
    organization: organizationOff ? false : undefined,
  };
  return { ...cached, general: { ...cached.general, telemetry } };
}

export function syncCachedPreferences(
  cacheKey: 'globalPreferences' | 'userPreferences',
  preferences: Preferences
): void {
  function restore(): void {
    const cached = getCache(cacheKey, 'cached');
    if (cached !== undefined)
      preferences.setRaw(fromCache(cached, preferences.getRaw()));
  }

  function restoreDefaults(): void {
    if (cacheKey === 'userPreferences')
      preferences.setDefaults(getCache(cacheKey, 'defaultCached') ?? {});
  }
  restore();
  restoreDefaults();

  function writeCache(): void {
    setCache(cacheKey, 'cached', { ...preferences.getRaw() });
    if (cacheKey === 'userPreferences')
      setCache(cacheKey, 'defaultCached', preferences.getDefaults());
  }
  const scheduleWrite = _.debounce(writeCache, cacheDelaySeconds * SECOND);
  preferences.events.on('update', (change) => {
    // Saving a telemetry setting can reload the tab before a debounced write.
    if (change?.subcategory === 'telemetry') writeCache();
    else scheduleWrite();
  });

  cacheEvents.on('change', ({ category, key }) => {
    if (category !== cacheKey) return;
    if (key === 'cached') restore();
    else if (key === 'defaultCached') restoreDefaults();
  });
}
