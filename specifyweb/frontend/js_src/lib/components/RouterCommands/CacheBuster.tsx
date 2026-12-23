/**
 * Force reload cachable resources
 */

import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { headerText } from '../../localization/header';
import { Http } from '../../utils/ajax/definitions';
import { ping } from '../../utils/ajax/ping';
import { invalidateViews } from '../FormParse/viewCache';
import { cachableUrls } from '../InitialContext';
import { Dialog } from '../Molecules/Dialog';

export const clearAllCache = async (): Promise<true> =>
  Promise.all(Array.from(cachableUrls, clearUrlCache)).then(() => {
    localStorage.clear();
    invalidateViews();
    return true;
  });

/** Reload the response body since Firefox can retain a cached GET after HEAD. */
export const clearUrlCache = async (url: string): Promise<void> =>
  ping(url, {
    method: 'GET',
    cache: 'reload',
    errorMode: 'silent',
    expectedErrors: [Http.NOT_FOUND, Http.NOT_ALLOWED],
  }).then(() => console.log(`Cleaned cache from ${url}`));

export function CacheBuster(): JSX.Element | null {
  const [isLoaded] = useAsyncState(clearAllCache, true);

  return isLoaded === true ? (
    <Dialog
      buttons={commonText.goToHomepage()}
      /*
       * Can not simply reload the page here, as that would open the
       * cache buster dialog again causing a perpetual loop.
       */
      header={headerText.clearCache()}
      onClose={(): void => globalThis.location.replace('/specify/')}
    >
      {headerText.cacheCleared()}
    </Dialog>
  ) : null;
}
