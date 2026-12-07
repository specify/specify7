import React from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { mount } from '../../../tests/reactUtils';
import type { RA } from '../../../utils/types';
import {
  RouterUnloadProtect,
  UnloadProtectsContext,
  UnloadProtectsRefContext,
} from '../UnloadProtect';

test('browser unload is blocked only while there are unsaved changes', () => {
  const unloadProtectsRef: { current: RA<string> } = { current: [] };
  const router = createMemoryRouter([
    {
      path: '/',
      element: <RouterUnloadProtect singleResource={undefined} />,
    },
  ]);
  const renderRouter = (messages: RA<string>): JSX.Element => {
    unloadProtectsRef.current = messages;
    return (
      <UnloadProtectsContext.Provider value={messages}>
        <UnloadProtectsRefContext.Provider value={unloadProtectsRef}>
          <RouterProvider router={router} />
        </UnloadProtectsRefContext.Provider>
      </UnloadProtectsContext.Provider>
    );
  };
  const canUnload = (): boolean =>
    globalThis.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  const { rerender, unmount } = mount(renderRouter([]));
  expect(canUnload()).toBe(true);

  rerender(renderRouter(['Unsaved form', 'Unsaved query']));
  expect(canUnload()).toBe(false);

  rerender(renderRouter(['Unsaved query']));
  expect(canUnload()).toBe(false);

  rerender(renderRouter([]));
  expect(canUnload()).toBe(true);

  rerender(renderRouter(['Unsaved form']));
  expect(canUnload()).toBe(false);
  unmount();
  expect(canUnload()).toBe(true);
});
