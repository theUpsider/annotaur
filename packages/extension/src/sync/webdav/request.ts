import { basicAuthHeader } from './auth.js';
import {
  isAbortError,
  mapAbortToError,
  mapFetchExceptionToError,
  mapHttpStatusToError,
  shouldRetryStatus,
} from './errors.js';
import type { WebDavFetch, WebDavRawRequestOptions, WebDavRawResponse } from './types.js';
import { WebDavError } from './types.js';

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_MS = 250;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const defaultFetch: WebDavFetch = (input, init) => {
  const requestInit: RequestInit = {
    method: init.method,
    headers: init.headers,
    ...(init.redirect === undefined ? {} : { redirect: init.redirect }),
    ...(init.body === undefined ? {} : { body: init.body }),
    ...(init.signal === undefined ? {} : { signal: init.signal }),
  };
  return fetch(input, requestInit);
};

const asBodyInit = (body: BodyInit | undefined): BodyInit | undefined => body;

const mergeHeaders = (headers: HeadersInit | undefined, authHeader: string): Headers => {
  const merged = new Headers(headers);
  merged.set('Authorization', authHeader);
  if (!merged.has('Accept')) merged.set('Accept', '*/*');
  return merged;
};

const jitteredBackoff = (baseMs: number, attemptIndex: number, rng: () => number): number => {
  // Decision: retry jitter is uniform ±20% around exponential base to prevent synchronized retries.
  const exponential = baseMs * 2 ** attemptIndex;
  const jitter = 0.8 + rng() * 0.4;
  return Math.round(exponential * jitter);
};

type CombinedSignal = {
  readonly signal: AbortSignal;
  readonly cleanup: () => void;
  readonly isTimeout: () => boolean;
};

const combineSignals = (
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): CombinedSignal => {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = (): void => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted === true) controller.abort(callerSignal.reason);
  callerSignal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('WebDAV request timed out', 'AbortError'));
  }, timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onAbort);
    },
    isTimeout: () => timedOut,
  };
};

const responseToRaw = async (response: Response): Promise<WebDavRawResponse> => ({
  status: response.status,
  headers: response.headers,
  body: await response.arrayBuffer(),
});

const throwHttp = (response: Response): never => {
  const mapped = mapHttpStatusToError(response.status, response.statusText);
  throw (
    mapped ?? new WebDavError('serverError', 'WebDAV request failed', { status: response.status })
  );
};

const shouldRetryError = (err: WebDavError): boolean => err.code === 'network';

export const request = async (
  method: string,
  url: string,
  options: WebDavRawRequestOptions,
): Promise<WebDavRawResponse> => {
  const maxAttempts = Math.max(1, options.retry?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const baseMs = options.retry?.baseMs ?? DEFAULT_BASE_MS;
  const rng = options.retry?.rng ?? Math.random;
  const sleep = options.retry?.sleep ?? defaultSleep;
  const fetchImpl = options.fetchImpl ?? defaultFetch;
  const headers = mergeHeaders(
    options.headers,
    basicAuthHeader(options.creds.username, options.creds.password),
  );
  let lastError: WebDavError | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const combined = combineSignals(options.signal, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, {
        method,
        headers: new Headers(headers),
        body: asBodyInit(options.body),
        signal: combined.signal,
        redirect: 'follow',
      });
      if (response.status >= 200 && response.status < 300) return await responseToRaw(response);
      if (!shouldRetryStatus(response.status) || attempt === maxAttempts - 1) throwHttp(response);
      lastError = mapHttpStatusToError(response.status, response.statusText) ?? undefined;
    } catch (err) {
      const mapped = isAbortError(err)
        ? mapAbortToError(err, combined.isTimeout())
        : mapFetchExceptionToError(err);
      if (!shouldRetryError(mapped) || attempt === maxAttempts - 1) throw mapped;
      lastError = mapped;
    } finally {
      combined.cleanup();
    }
    await sleep(jitteredBackoff(baseMs, attempt, rng));
  }

  throw lastError ?? new WebDavError('network', 'WebDAV request failed');
};

export const webDavRequestDefaults = {
  timeoutMs: DEFAULT_TIMEOUT_MS,
  maxAttempts: DEFAULT_MAX_ATTEMPTS,
  baseMs: DEFAULT_BASE_MS,
} as const;

export const computeRetryDelayMs = (
  attemptIndex: number,
  options: { readonly baseMs?: number; readonly rng?: () => number } = {},
): number =>
  jitteredBackoff(options.baseMs ?? DEFAULT_BASE_MS, attemptIndex, options.rng ?? Math.random);

export const buildWebDavHeaders = (
  creds: WebDavRawRequestOptions['creds'],
  headers?: HeadersInit,
): Headers => mergeHeaders(headers, basicAuthHeader(creds.username, creds.password));

export const requestSupportsBody = (method: string): boolean =>
  method !== 'GET' && method !== 'HEAD' && method.length > 0;

export const retryPlan = (
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  baseMs = DEFAULT_BASE_MS,
  rng: () => number = Math.random,
): readonly number[] => {
  const attempts = Math.max(1, maxAttempts);
  const delays: number[] = [];
  for (let attempt = 0; attempt < attempts - 1; attempt += 1) {
    delays.push(jitteredBackoff(baseMs, attempt, rng));
  }
  return delays;
};

export const methodAllowsRedirectRewrite = (method: string): boolean =>
  method.toUpperCase() === 'GET' || method.toUpperCase() === 'HEAD';

export const normalizeMethod = (method: string): string => method.trim().toUpperCase();

export const isRetryableMethod = (method: string): boolean =>
  ['GET', 'HEAD', 'PUT', 'DELETE', 'PROPFIND', 'MKCOL'].includes(normalizeMethod(method));

export const hasRequestBody = (body: BodyInit | undefined): boolean => body !== undefined;

export const defaultTimeoutMs = (): number => DEFAULT_TIMEOUT_MS;

export const defaultRetryAttempts = (): number => DEFAULT_MAX_ATTEMPTS;
