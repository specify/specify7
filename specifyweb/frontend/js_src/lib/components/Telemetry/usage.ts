import React from 'react';

import { readCookie } from '../../utils/ajax/cookies';
import { csrfToken } from '../../utils/ajax/csrfToken';
import { chunk } from '../../utils/utils';
import { MINUTE } from '../Atoms/timeUnits';
import { userInformation } from '../InitialContext/userInformation';
import { globalPreferences } from '../Preferences/globalPreferences';
import { userPreferences } from '../Preferences/userPreferences';

const maxCount = 1000;
const maxToolsPerBatch = 32;
let countVisit: ((key: string) => void) | undefined;
export const visit = (key: string): void => countVisit?.(key);

const current = (collection?: string, token?: string): boolean =>
  collection === readCookie('collection') &&
  token === readCookie('csrftoken') &&
  globalPreferences.get('general', 'telemetry', 'usage') &&
  userPreferences.get('general', 'telemetry', 'usage');

/** Keep counters for this tab. A failed send never interrupts a user. */
export function useUsage(): void {
  const eligible =
    globalThis.isSecureContext && userInformation.isauthenticated;
  const pending = React.useRef(new Map<string, number>()).current;
  React.useLayoutEffect(() => {
    if (!eligible) return undefined;

    const collection = readCookie('collection');
    const token = readCookie('csrftoken');
    const controller = new AbortController();
    let ready = false;
    let first = true;

    function stop(): void {
      if (controller.signal.aborted) return;
      countVisit = undefined;
      pending.clear();
      controller.abort();
    }

    function flush(): void {
      if (controller.signal.aborted || !ready) return;
      if (!current(collection, token)) {
        stop();
        return;
      }
      if (pending.size === 0) return;
      const batches = chunk(Array.from(pending), maxToolsPerBatch);
      pending.clear();
      first = false;
      batches.forEach((batch) => {
        void fetch('/telemetry/v1/usage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrfToken,
          },
          referrerPolicy: 'origin',
          redirect: 'error',
          keepalive: true,
          signal: controller.signal,
          body: JSON.stringify(Object.fromEntries(batch)),
        }).catch(() => undefined);
      });
    }

    countVisit = (key): void => {
      pending.set(key, Math.min(maxCount, (pending.get(key) ?? 0) + 1));
      if (first) flush();
    };

    // Both fetches reuse the preference requests already made during startup.
    void Promise.all([globalPreferences.fetch(), userPreferences.fetch()])
      .then(() => {
        ready = true;
        return void flush();
      })
      .catch(stop);

    const onChange = (): void => {
      if (!current(collection, token)) stop();
    };
    const offGlobal = globalPreferences.events.on('update', onChange);
    const offUser = userPreferences.events.on('update', onChange);
    const timer = setInterval(flush, MINUTE);
    globalThis.addEventListener('pagehide', flush);
    return () => {
      countVisit = undefined;
      controller.abort();
      offGlobal();
      offUser();
      clearInterval(timer);
      globalThis.removeEventListener('pagehide', flush);
    };
  }, [eligible, pending]);
}
