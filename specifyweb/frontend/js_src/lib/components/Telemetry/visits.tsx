import React from 'react';
import { useLocation } from 'react-router-dom';

import { eventListener } from '../../utils/events';
import type { RA } from '../../utils/types';
import type { EnhancedRoute } from '../Router/RouterUtils';
import routes from './routes.json';

// Error views load during preference setup. Keep route observation independent of preferences.
export const routeEvents = eventListener<{ readonly visit: string }>();
const catalog = new Map<string, string>(Object.entries(routes));
const RejectedRoute = React.createContext<
  React.MutableRefObject<boolean> | undefined
>(undefined);

/**
 * The shared not-found and access-denied views can be the initial content
 * of a matched route. Suppress that visit before the effect runs.
 */
export function useRejectedRoute(): void {
  const rejected = React.useContext(RejectedRoute);
  React.useLayoutEffect(() => {
    if (rejected !== undefined) rejected.current = true;
    return () => {
      if (rejected !== undefined) rejected.current = false;
    };
  }, [rejected]);
}

function RouteVisit({
  screen,
  children,
}: {
  readonly screen: string;
  readonly children: React.ReactNode;
}): JSX.Element {
  // React Router supplies the background location while an overlay is open.
  const { pathname, state, search } = useLocation();
  const rejected = React.useRef(false);
  const previous = React.useRef<{
    readonly path: string;
    readonly recordSet: string | null;
    readonly isPage: boolean;
  }>();

  React.useEffect(() => {
    if (rejected.current) return;
    const path = screen.endsWith('.open')
      ? screen
      : pathname.replace(/\/+$/u, '');
    const recordSet =
      screen === 'record.view'
        ? new URLSearchParams(search).get('recordsetid')
        : null;
    /*
     * Back from page two restores the initial redirect without RecordSet
     * state. Compare the set locally in both directions.
     */
    const isPage = state?.type === 'RecordSet';
    const paging =
      (isPage || previous.current?.isPage === true) &&
      recordSet !== null &&
      previous.current?.recordSet === recordSet;
    if (!paging && previous.current?.path !== path)
      routeEvents.trigger('visit', screen);
    previous.current = { path, recordSet, isPage };
  }, [pathname, screen, search, state]);

  return (
    <RejectedRoute.Provider value={rejected}>{children}</RejectedRoute.Provider>
  );
}

/**
 * Observe approved lazy pages inside their existing Suspense and error
 * boundaries. An abandoned load or a failed initial render never commits.
 */
export function observeRoutes(
  definitions: RA<EnhancedRoute>,
  parent = ''
): RA<EnhancedRoute> {
  return definitions.map((route) => {
    const path = [parent, route.path].filter(Boolean).join('/');
    const screen = catalog.get(path);
    const load = route.element;
    if (screen === undefined || typeof load !== 'function')
      return route.children === undefined
        ? route
        : { ...route, children: observeRoutes(route.children, path) };

    // A tool can have nested pages (e.g. the Queries dialog). Count its root once.
    return {
      ...route,
      element: async (): Promise<React.FunctionComponent> => {
        const Page = await load();
        return function ObservedPage(): JSX.Element {
          return (
            <RouteVisit screen={screen}>
              <Page />
            </RouteVisit>
          );
        };
      },
    };
  });
}
