import { act, render, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';

import { requireContext } from '../../../tests/helpers';
import { setCache } from '../../../utils/cache';
import type { RA } from '../../../utils/types';
import { globalPreferences } from '../../Preferences/globalPreferences';
import { userPreferences } from '../../Preferences/userPreferences';
import { overlayRoutes } from '../../Router/OverlayRoutes';
import type { EnhancedRoute } from '../../Router/RouterUtils';
import { routes } from '../../Router/Routes';
import tools from '../routes.json';
import { useUsage } from '../usage';
import { observeRoutes, routeEvents } from '../visits';

requireContext();

const post = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
const original = globalThis.fetch;
beforeEach(() => {
  Object.defineProperty(globalThis, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  globalPreferences.setRaw({});
  userPreferences.setRaw({});
  globalThis.fetch = post
    .mockReset()
    .mockResolvedValue(new Response(null, { status: 202 }));
});
afterEach(() => {
  globalThis.fetch = original;
});

const emptyPage = Promise.resolve(() => null);

async function openSearch(): Promise<void> {
  const [route] = observeRoutes([
    { path: 'express-search', element: async () => emptyPage },
  ]);
  if (typeof route.element !== 'function') return;
  const Search = await route.element();
  function App(): JSX.Element {
    useUsage();
    return <Search />;
  }
  render(
    <React.StrictMode>
      <MemoryRouter initialEntries={['/specify/express-search/?q=private']}>
        <App />
      </MemoryRouter>
    </React.StrictMode>
  );
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
}

test('counts one search page and batches subsequent tool opens without URLs or IDs', async () => {
  await openSearch();
  routeEvents.trigger('visit', 'statistics');
  routeEvents.trigger('visit', 'statistics');
  routeEvents.trigger('visit', 'locality.update');
  globalThis.dispatchEvent(new Event('pagehide'));
  expect(
    post.mock.calls.map(([url, options]) => [
      url,
      JSON.parse(String(options?.body)),
    ])
  ).toEqual([
    ['/telemetry/v1/usage', { 'search.express': 1 }],
    ['/telemetry/v1/usage', { statistics: 2, 'locality.update': 1 }],
  ]);
});

test('counts approved tables and subpages without repeating the parent or sharing IDs', async () => {
  const pages = await Promise.all(
    ['dataviews/:tableName', 'security'].map(async (path) => {
      const [route] = observeRoutes([
        {
          path,
          element: async (): Promise<React.FunctionComponent> => emptyPage,
        },
      ]);
      if (typeof route.element !== 'function') return null;
      const Page = await route.element();
      return (
        <Route element={<Page />} key={path} path={`/specify/${path}/*`} />
      );
    })
  );
  const visits = jest.fn();
  const off = routeEvents.on('visit', visits);
  const { result } = renderHook(useNavigate, {
    wrapper: ({ children }) => (
      <MemoryRouter
        initialEntries={['/specify/dataviews/CollectionObject/?q=secret']}
      >
        <Routes>{pages}</Routes>
        {children}
      </MemoryRouter>
    ),
  });
  const visit = (path: string): void => {
    act(() => {
      void result.current(`/specify/${path}/`);
    });
  };
  visit('dataviews/locality');
  visit('dataviews/private');
  visit('security/user/42');
  visit('security/user/99');
  visit('security/institution/role/new');
  off();
  expect(visits.mock.calls.map(([key]) => key)).toEqual([
    'dataviews.table#table#collectionobject',
    'dataviews.table#table#locality',
    'dataviews.table',
    'security.open',
    'security.open#subpage#user',
    'security.open#subpage#institution-role-new',
  ]);
});

const hideNames = { general: { telemetry: { organization: false } } };
const flag = 'X-Specify-Organization';

test('cached preferences cannot override an organization opt-out', async () => {
  userPreferences.setRaw(hideNames);
  setCache('userPreferences', 'cached', {
    general: { telemetry: { organization: true } },
  });
  expect(userPreferences.get('general', 'telemetry', 'organization')).toBe(
    false
  );
  await openSearch();
  expect(post.mock.calls[0][1]?.headers).not.toHaveProperty(flag);
});

test.each([globalPreferences, userPreferences])(
  'organization details default on until either preference is disabled (%#)',
  async (preferences) => {
    await openSearch();
    expect(post.mock.calls[0][1]?.headers).toHaveProperty(flag, '1');
    routeEvents.trigger('visit', 'statistics');
    preferences.setRaw(hideNames);
    globalThis.dispatchEvent(new Event('pagehide'));
    expect(post.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(post.mock.calls[1][1]?.headers).not.toHaveProperty(flag);
    expect(JSON.parse(String(post.mock.calls[1][1]?.body))).toEqual({
      statistics: 1,
    });
  }
);

test.each(['globalPreferences', 'userPreferences'] as const)(
  'a cached %s opt-out anonymizes queued visits in other tabs',
  async (scope) => {
    await openSearch();
    routeEvents.trigger('visit', 'statistics');
    setCache(scope, 'cached', hideNames);
    globalThis.dispatchEvent(new Event('pagehide'));
    expect(post.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(post.mock.calls[1][1]?.headers).not.toHaveProperty(flag);
  }
);

test.each([globalPreferences, userPreferences])(
  'an opt-out discards queued counts (%#)',
  async (preferences) => {
    await openSearch();
    routeEvents.trigger('visit', 'statistics');
    preferences.setRaw({ general: { telemetry: { usage: false } } });
    globalThis.dispatchEvent(new Event('pagehide'));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]?.signal?.aborted).toBe(true);
  }
);

// New top-level tools should be counted or deliberately excluded.
test('covers the main router and dialogs, grouping nested tabs under their tool', () => {
  function pages(definitions: RA<EnhancedRoute>, parent = ''): RA<string> {
    return definitions.flatMap(({ path, element, children }) => {
      const template = [parent, path].filter(Boolean).join('/');
      return typeof element === 'function'
        ? [template]
        : pages(children ?? [], template);
    });
  }
  expect(new Set(pages([...routes, ...overlayRoutes]))).toEqual(
    new Set([
      ...Object.keys(tools),
      '',
      'overlay/not-found',
      'developer/crash-report-visualizer',
      'command/logout',
      'command/clear-cache',
      'command/switch-collection/:collectionId',
      'command/test-error',
      // These resolve a record or schema and redirect to its canonical page.
      'bycatalog/:collectionCode/:catalogNumber/',
      'data-model/:tableName',
      'record-set/:id',
      'record-set/:id/:index',
    ])
  );
});
