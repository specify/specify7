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

// Once withdrawn, a later opt-in cannot identify queued anonymous visits.
function checkOrganization(identified: AbortController): void {
  if (
    !globalPreferences.get('general', 'telemetry', 'organization') ||
    !userPreferences.get('general', 'telemetry', 'organization')
  )
    identified.abort();
}

function send(
  counts: ReadonlyMap<string, number>,
  anonymous: AbortSignal,
  identified: AbortSignal
): void {
  const named = !identified.aborted;
  chunk(Array.from(counts), maxToolsPerBatch).forEach((batch) => {
    void fetch('/telemetry/v1/usage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrfToken,
        ...(named ? { 'X-Specify-Organization': '1' } : {}),
      },
      referrerPolicy: 'origin',
      redirect: 'error',
      keepalive: true,
      signal: named ? identified : anonymous,
      body: JSON.stringify(Object.fromEntries(batch)),
    }).catch(() => undefined);
  });
}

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
    const identified = new AbortController();
    let ready = false;
    let first = true;

    function stop(): void {
      if (controller.signal.aborted) return;
      countVisit = undefined;
      pending.clear();
      identified.abort();
      controller.abort();
    }

    function canSend(): boolean {
      if (controller.signal.aborted || !ready) return false;
      if (!current(collection, token)) stop();
      checkOrganization(identified);
      return !controller.signal.aborted;
    }

    function flush(): void {
      if (!canSend() || pending.size === 0) return;
      send(pending, controller.signal, identified.signal);
      pending.clear();
      first = false;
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

    const offGlobal = globalPreferences.events.on('update', canSend);
    const offUser = userPreferences.events.on('update', canSend);
    const timer = setInterval(flush, MINUTE);
    globalThis.addEventListener('pagehide', flush);
    return () => {
      countVisit = undefined;
      identified.abort();
      controller.abort();
      offGlobal();
      offUser();
      clearInterval(timer);
      globalThis.removeEventListener('pagehide', flush);
    };
  }, [eligible, pending]);
}
