import { ajax } from '../index';

const response = (text: string): Response =>
  Object.assign(new Response(undefined, { status: 200 }), {
    text: async () => text,
  });

test('a fresh GET waits for an in-flight GET instead of reusing it', async () => {
  const originalEnvironment = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  let resolveFirst!: (response: Response) => void;
  const fetchMock = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
    .mockResolvedValueOnce(response('fresh'));

  try {
    process.env.NODE_ENV = 'production';
    globalThis.fetch = fetchMock;
    const first = ajax('/test-pending-refresh', { headers: {} });
    const normal = ajax('/test-pending-refresh', { headers: {} });
    const refresh = ajax('/test-pending-refresh', {
      headers: {},
      waitForPendingGet: true,
    });
    const anotherRefresh = ajax('/test-pending-refresh', {
      headers: {},
      waitForPendingGet: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFirst(response('old'));
    expect((await first).data).toBe('old');
    expect((await normal).data).toBe('old');
    expect((await refresh).data).toBe('fresh');
    expect((await anotherRefresh).data).toBe('fresh');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).not.toHaveProperty('waitForPendingGet');
  } finally {
    process.env.NODE_ENV = originalEnvironment;
    if (originalFetch === undefined)
      Reflect.deleteProperty(globalThis, 'fetch');
    else globalThis.fetch = originalFetch;
  }
});

test.each(['__proto__', 'constructor', 'toString'])(
  'deduplicates and clears a GET for the URL %s',
  async (url) => {
    const originalEnvironment = process.env.NODE_ENV;
    const originalFetch = globalThis.fetch;
    let resolveFirst!: (response: Response) => void;
    const fetchMock = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(response('fresh'));

    try {
      process.env.NODE_ENV = 'production';
      globalThis.fetch = fetchMock;
      const first = ajax(url, { headers: {} });
      const duplicate = ajax(url, { headers: {} });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      resolveFirst(response('original'));
      expect((await first).data).toBe('original');
      expect((await duplicate).data).toBe('original');
      expect((await ajax(url, { headers: {} })).data).toBe('fresh');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      process.env.NODE_ENV = originalEnvironment;
      if (originalFetch === undefined)
        Reflect.deleteProperty(globalThis, 'fetch');
      else globalThis.fetch = originalFetch;
    }
  }
);

test('a fresh GET proceeds when the in-flight GET fails', async () => {
  const originalEnvironment = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  let resolveFirst!: (response: Response) => void;
  const fetchMock = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
    .mockResolvedValueOnce(response('{"value":"fresh"}'));
  const consoleError = jest
    .spyOn(console, 'error')
    .mockImplementation(() => {});

  try {
    process.env.NODE_ENV = 'production';
    globalThis.fetch = fetchMock;
    const options = {
      headers: { Accept: 'application/json' as const },
      errorMode: 'silent' as const,
    };
    const first = ajax('/test-failed-pending-refresh', options);
    const failure = expect(first).rejects.toBeDefined();
    const refresh = ajax<{ readonly value: string }>(
      '/test-failed-pending-refresh',
      { ...options, waitForPendingGet: true }
    );

    resolveFirst(response('invalid json'));
    await failure;
    expect((await refresh).data).toEqual({ value: 'fresh' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    process.env.NODE_ENV = originalEnvironment;
    if (originalFetch === undefined)
      Reflect.deleteProperty(globalThis, 'fetch');
    else globalThis.fetch = originalFetch;
    consoleError.mockRestore();
  }
});

test('GET requests never reuse or get cleared by an overlapping POST', async () => {
  const originalEnvironment = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  let resolveFirst!: (response: Response) => void;
  let resolvePost!: (response: Response) => void;
  const fetchMock = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
    .mockReturnValueOnce(new Promise((resolve) => (resolvePost = resolve)))
    .mockResolvedValueOnce(response('fresh'));
  try {
    process.env.NODE_ENV = 'production';
    globalThis.fetch = fetchMock;
    const url = '/stored_query/folders/';
    const first = ajax(url, { headers: {} });
    const post = ajax(url, { method: 'POST', headers: {}, body: {} });
    const normal = ajax(url, { headers: {} });
    const refresh = ajax(url, { headers: {}, waitForPendingGet: true });
    resolvePost(response('created folder'));
    expect((await post).data).toBe('created folder');
    const afterPost = ajax(url, { headers: {} });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    resolveFirst(response('old folders'));
    expect((await first).data).toBe('old folders');
    expect((await normal).data).toBe('old folders');
    expect((await afterPost).data).toBe('old folders');
    expect((await refresh).data).toBe('fresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  } finally {
    process.env.NODE_ENV = originalEnvironment;
    if (originalFetch === undefined)
      Reflect.deleteProperty(globalThis, 'fetch');
    else globalThis.fetch = originalFetch;
  }
});

test('a GET started during a POST makes its own request', async () => {
  const originalEnvironment = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  let resolvePost!: (response: Response) => void;
  const fetchMock = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockReturnValueOnce(new Promise((resolve) => (resolvePost = resolve)))
    .mockResolvedValueOnce(response('folders'));
  try {
    process.env.NODE_ENV = 'production';
    globalThis.fetch = fetchMock;
    const post = ajax('/folder-post-first', { method: 'POST', headers: {} });
    const get = ajax('/folder-post-first', { headers: {} });
    expect((await get).data).toBe('folders');
    resolvePost(response('created folder'));
    expect((await post).data).toBe('created folder');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    process.env.NODE_ENV = originalEnvironment;
    if (originalFetch === undefined)
      Reflect.deleteProperty(globalThis, 'fetch');
    else globalThis.fetch = originalFetch;
  }
});
