import { getCache, setCache } from '../../utils/cache';

/**
 * A view set can affect multiple forms across tabs. Change their cache key
 * together, even if the browser rounds consecutive saves to the same time.
 */
export function invalidateViews(): void {
  const previous = getCache('forms', 'viewVersion') ?? 0;
  setCache('forms', 'viewVersion', Math.max(Date.now(), previous + 1));
}
