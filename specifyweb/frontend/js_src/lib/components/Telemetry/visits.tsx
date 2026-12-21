import React from 'react';
import { matchPath, useLocation, useParams } from 'react-router-dom';

import { eventListener } from '../../utils/events';
import type { IR, RA } from '../../utils/types';
import type { EnhancedRoute } from '../Router/RouterUtils';
import details from './details.json';
import routes from './routes.json';

// Error views load during preference setup. Keep route observation independent of preferences.
export const routeEvents = eventListener<{ readonly visit: string }>();
const catalog = new Map<string, string>(Object.entries(routes));
const tables = new Map<string, RA<string>>(
  Object.entries(details.routes).map(([key, group]) => [
    key,
    details.tables[group as keyof typeof details.tables],
  ])
);
const subpages = new Map<string, IR<string>>(Object.entries(details.subpages));
function counter(screen: string, table?: string): string {
  return table !== undefined && tables.get(screen)?.includes(table) === true
    ? `${screen}#table#${table}`
    : screen;
}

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
  const table = useParams().tableName?.toLowerCase();
  const rejected = React.useRef(false);
  const previous = React.useRef<{
    readonly path: string;
    readonly subpage?: string;
    readonly table?: string;
    readonly recordSet: string | null;
    readonly isPage: boolean;
  }>();

  React.useEffect(() => {
    if (rejected.current) return;
    const key = counter(screen, table);
    const path = screen.endsWith('.open') ? key : pathname.replace(/\/+$/u, '');
    // Match fixed page labels. Never send IDs or URL fragments.
    const subpage = Object.entries(subpages.get(screen) ?? {}).find(
      ([pattern]) => matchPath(`/specify/${pattern}`, pathname) !== null
    )?.[1];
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
      previous.current?.recordSet === recordSet &&
      previous.current.table === table;
    if (!paging && previous.current?.path !== path)
      routeEvents.trigger('visit', key);
    if (subpage !== undefined && subpage !== previous.current?.subpage)
      routeEvents.trigger('visit', `${screen}#subpage#${subpage}`);
    previous.current = { path, recordSet, isPage, table, subpage };
  }, [pathname, screen, search, state, table]);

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
