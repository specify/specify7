import { Http } from '../../../utils/ajax/definitions';
import * as pingModule from '../../../utils/ajax/ping';
import { getCache } from '../../../utils/cache';
import { invalidateViews } from '../../FormParse/viewCache';
import { cachableUrls } from '../../InitialContext';
import { clearAllCache, clearUrlCache } from '../CacheBuster';

afterEach(() => {
  jest.restoreAllMocks();
});

test('clearUrlCache replaces the cached GET response at the same URL', async () => {
  const pingSpy = jest.spyOn(pingModule, 'ping').mockResolvedValue(Http.OK);

  await clearUrlCache('http://localhost/fake/cachable');

  expect(pingSpy).toHaveBeenCalledTimes(1);
  expect(pingSpy).toHaveBeenCalledWith(
    'http://localhost/fake/cachable',
    expect.objectContaining({ method: 'GET', cache: 'reload' })
  );
});

test('clearAllCache clears stored data, invalidates views and reloads registered URLs', async () => {
  const pingSpy = jest.spyOn(pingModule, 'ping').mockResolvedValue(Http.OK);
  const url = 'http://localhost/fake/cachable';
  cachableUrls.add(url);

  const now = Date.now();
  jest.spyOn(Date, 'now').mockReturnValue(now);
  invalidateViews();
  localStorage.setItem('testKey', 'testValue');

  const result = await clearAllCache();

  cachableUrls.delete(url);

  expect(result).toBe(true);
  expect(localStorage.getItem('testKey')).toBeNull();
  expect(getCache('forms', 'viewVersion')).toBeGreaterThan(now);
  expect(pingSpy).toHaveBeenCalledWith(
    url,
    expect.objectContaining({ method: 'GET', cache: 'reload' })
  );
});
