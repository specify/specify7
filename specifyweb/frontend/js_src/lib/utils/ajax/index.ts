import type { IR, RA } from '../types';
import { setDevelopmentGlobal } from '../types';
import { csrfToken } from './csrfToken';
import { Http } from './definitions';
import { csrfSafeMethod, extractAppResourceId, isExternalUrl } from './helpers';
import { handleAjaxResponse } from './response';

// FEATURE: make all back-end endpoints accept JSON

export type MimeType =
  | 'application/json'
  | 'application/octet-stream'
  | 'text/plain'
  | 'text/xml';

export type AjaxResponseObject<RESPONSE_TYPE> = {
  /*
   * Parsed response
   * Parser is selected based on the value of options.headers.Accept:
   *   - application/json - json
   *   - text/xml - xml
   *   - application/octet-stream - binary data
   *   - else (i.e text/plain) - string
   */
  readonly data: RESPONSE_TYPE;
  readonly response: Response;
  // One of expectedErrors
  readonly status: number;
};

export type AjaxErrorMode = 'dismissible' | 'silent' | 'visible';

/**
 * If making a GET request to a URL before previous request resolved, return
 * the previous promise rather then make a new request.
 */
const pendingRequests = new Map<string, Promise<unknown>>();

export type AjaxMethod =
  | 'DELETE'
  | 'GET'
  | 'HEAD'
  | 'OPTIONS'
  | 'PATCH'
  | 'POST'
  | 'PUT';

/**
 * These methods usually don't modify data, so if they fail it is not a big
 * deal. If on the other than POST, PUT, DELETE, or PATCH request fails, it
 * may cause data loss or data corruption
 */
const safeMethods: ReadonlySet<AjaxMethod> = new Set([
  'OPTIONS',
  'GET',
  'HEAD',
]);

const testAjaxMockPromise: Promise<
  (typeof import('../../tests/ajax'))['ajaxMock'] | undefined
> =
  process.env.NODE_ENV === 'test'
    ? import('../../tests/ajax').then(({ ajaxMock }) => ajaxMock)
    : Promise.resolve(undefined);

export type AjaxProps = Omit<RequestInit, 'body' | 'headers' | 'method'> & {
  readonly method?: AjaxMethod;
  /**
   * If object is passed to body, it is stringified and proper HTTP header is set
   * Can wrap request body object in formData() to encode body as form data
   */
  readonly body?: FormData | IR<unknown> | RA<unknown> | string;
  /**
   * Validates and parses response as JSON if 'Accept' header is 'application/json'
   * Validates and parses response as XML if 'Accept' header is 'text/xml'
   */
  readonly headers: IR<string | undefined> & { readonly Accept?: MimeType };
  // REFACTOR: consider including ok,no_response,created by default
  /**
   * Throw if returned response code is an error, and is not on this list.
   * If you want to manually handle some error, add the HTTP code to this list
   */
  readonly expectedErrors?: RA<number>;
  /**
   * If 'visible', spawn a modal error message dialog on crash
   * If 'silent', don't show the error dialog
   * If 'dismissible', show the error dialog, but allow closing it
   */
  readonly errorMode?: AjaxErrorMode;
  /** Wait for an existing GET to finish before fetching this URL again. */
  readonly waitForPendingGet?: boolean;
};

/**
 * All front-end network requests should go through this utility.
 *
 * Wraps native fetch in useful helpers:
 * - Automatically adds CSRF token to non GET requests
 * - Casts response to correct typescript type
 * - Parses JSON and XML responses
 * - Handlers errors (including permission errors)
 * - Helps with request mocking in tests
 */
export async function ajax<RESPONSE_TYPE = string>(
  url: string,
  /** These options are passed directly to fetch() */
  {
    headers: { Accept: accept, ...headers },
    method = 'GET',
    /** Ajax-specific options that are not passed to fetch() */
    expectedErrors = [],
    errorMode = safeMethods.has(method) ? 'dismissible' : 'visible',
    waitForPendingGet = false,
    ...options
  }: AjaxProps
): Promise<AjaxResponseObject<RESPONSE_TYPE>> {
  /**
   * When running in a test environment, mock the calls rather than make
   * actual requests
   */
  // REFACTOR: replace this with a mock
  if (process.env.NODE_ENV === 'test') {
    const ajaxMock = await testAjaxMockPromise;
    if (typeof ajaxMock !== 'function')
      throw new Error('Failed to initialize ajax test mock');
    return ajaxMock<RESPONSE_TYPE>(url, {
      headers: { Accept: accept, ...headers },
      method,
      expectedErrors,
      errorMode,
      ...options,
    });
  }
  /*
   * Don't share a pre-save request with a forced refresh. Regular GETs may
   * also expect a different response type from the refresh request.
   */
  const reload = method === 'GET' && options.cache === 'reload';
  if (reload) pendingRequests.delete(url);
  const pending = pendingRequests.get(url);
  if (method === 'GET' && pending !== undefined) {
    if (!waitForPendingGet)
      return pending as Promise<AjaxResponseObject<RESPONSE_TYPE>>;
    // The original caller handles any error; a refresh should still proceed.
    await pending.then(
      () => undefined,
      () => undefined
    );
    const replacement = pendingRequests.get(url);
    if (replacement !== undefined)
      return replacement as Promise<AjaxResponseObject<RESPONSE_TYPE>>;
  }
  const acceptBlobResponse = accept === 'application/octet-stream';
  const request = fetch(url, {
    ...options,
    method,
    body:
      typeof options.body === 'object' && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body,
    headers: {
      ...(typeof options.body === 'object' &&
      !(options.body instanceof FormData)
        ? {
            'Content-Type': 'application/json',
          }
        : {}),
      ...(csrfSafeMethod.has(method) || isExternalUrl(url)
        ? {}
        : { 'X-CSRFToken': csrfToken }),
      ...headers,
      ...(typeof accept === 'string' ? { Accept: accept } : {}),
    },
  })
    .then(async (response) =>
      Promise.all([
        response,
        acceptBlobResponse && response.ok ? response.blob() : response.text(),
      ])
    )
    .then(
      ([response, text]: readonly [Response, Blob | string]) => {
        extractAppResourceId(url, response);
        return handleAjaxResponse<RESPONSE_TYPE>({
          expectedErrors,
          accept,
          errorMode,
          response,
          text: typeof text === 'string' ? text : '',
          data: typeof text === 'string' ? undefined : text,
        });
      },
      // This happens when request is aborted (i.e, page is restarting)
      (error) => {
        console.error(error);
        const response = new Response(undefined, {
          status: Http.MISDIRECTED,
        });
        Object.defineProperty(response, 'url', { value: url });
        return handleAjaxResponse<RESPONSE_TYPE>({
          expectedErrors,
          accept,
          errorMode,
          response,
          text: error.toString(),
        });
      }
    )
    .finally(() => {
      if (pendingRequests.get(url) === request) pendingRequests.delete(url);
    });

  if (method === 'GET' && !reload) pendingRequests.set(url, request);
  return request;
}

setDevelopmentGlobal('_ajax', ajax);
