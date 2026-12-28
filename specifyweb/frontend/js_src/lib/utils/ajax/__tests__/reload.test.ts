import { Http } from '../definitions';
import { ajax } from '../index';
import { ping } from '../ping';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('a cache reload bypasses pending GETs and keeps their results separate', async () => {
  const url = '/context/schema_localization.json?lang=en';
  const options = { headers: { Accept: 'application/json' } } as const;
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: Http.OK,
    text: jest.fn().mockResolvedValue('{"name":"Updated"}'),
  });
  // Exercise the real request sharing logic, which the fixture loader skips.
  jest.replaceProperty(process, 'env', {
    ...process.env,
    NODE_ENV: 'production',
  });
  globalThis.fetch = fetchMock;

  const first = ajax(url, options);
  const duplicate = ajax(url, options);
  const refresh = ping(url, { method: 'GET', cache: 'reload' });
  const afterSave = ajax(url, options);
  expect(fetchMock.mock.calls).toEqual([
    [url, expect.objectContaining(options)],
    [url, expect.objectContaining({ method: 'GET', cache: 'reload' })],
    [url, expect.objectContaining(options)],
  ]);
  await expect(duplicate).resolves.toBe(await first);
  await expect(refresh).resolves.toBe(Http.OK);
  await expect(afterSave).resolves.toMatchObject({
    data: { name: 'Updated' },
  });
});
