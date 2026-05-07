import { WebDavError, type WebDavErrorCode } from './types.js';

const HTTP_ERROR_MESSAGES: Record<WebDavErrorCode, string> = {
  network: 'WebDAV network request failed',
  timeout: 'WebDAV request timed out',
  auth: 'WebDAV authentication failed',
  forbidden: 'WebDAV permission denied',
  notFound: 'WebDAV resource not found',
  conflict: 'WebDAV resource conflict',
  precondition: 'WebDAV precondition failed',
  quota: 'WebDAV storage quota exceeded',
  methodNotAllowed: 'WebDAV method not allowed',
  serverError: 'WebDAV server error',
  parseError: 'WebDAV response could not be parsed',
  invalidUrl: 'WebDAV URL is invalid',
};

export const messageForCode = (code: WebDavErrorCode): string => HTTP_ERROR_MESSAGES[code];

export const mapHttpStatusCode = (status: number): WebDavErrorCode | null => {
  if (status >= 200 && status < 300) return null;
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 405) return 'methodNotAllowed';
  if (status === 409) return 'conflict';
  if (status === 412) return 'precondition';
  if (status === 507) return 'quota';
  if (status === 408 || status === 423 || status === 429) return 'serverError';
  if (status >= 500) return 'serverError';
  if (status >= 400) return 'serverError';
  return 'serverError';
};

export const mapHttpStatusToError = (status: number, statusText = ''): WebDavError | null => {
  const code = mapHttpStatusCode(status);
  if (code === null) return null;
  const suffix = statusText.trim().length > 0 ? ` (${statusText.trim()})` : '';
  return new WebDavError(code, `${messageForCode(code)}: HTTP ${status}${suffix}`, { status });
};

export const isAbortError = (err: unknown): boolean => {
  if (err instanceof DOMException) return err.name === 'AbortError';
  if (err instanceof Error) return err.name === 'AbortError';
  return false;
};

export const mapAbortToError = (err: unknown, isTimeout: boolean): WebDavError =>
  new WebDavError(
    isTimeout ? 'timeout' : 'network',
    isTimeout ? messageForCode('timeout') : 'WebDAV request was aborted',
    { cause: err },
  );

export const mapFetchExceptionToError = (err: unknown): WebDavError => {
  if (isAbortError(err)) return mapAbortToError(err, false);
  if (err instanceof WebDavError) return err;
  return new WebDavError('network', messageForCode('network'), { cause: err });
};

export const shouldRetryStatus = (status: number): boolean => {
  if (status === 408 || status === 429) return true;
  if (status === 501) return false;
  return status >= 500;
};

export const shouldThrowImmediately = (status: number): boolean => {
  if (shouldRetryStatus(status)) return false;
  return mapHttpStatusCode(status) !== null;
};

export const toWebDavError = (err: unknown): WebDavError => {
  if (err instanceof WebDavError) return err;
  return mapFetchExceptionToError(err);
};

export const statusIndicatesAuthentication = (status: number): boolean => status === 401;

export const statusIndicatesPermission = (status: number): boolean => status === 403;

export const statusIndicatesMissingResource = (status: number): boolean => status === 404;

export const statusIndicatesOptimisticConflict = (status: number): boolean =>
  status === 409 || status === 412;

export const statusIndicatesPermanentClientFailure = (status: number): boolean =>
  status >= 400 && status < 500 && status !== 408 && status !== 429;

export const statusIndicatesCapacityFailure = (status: number): boolean => status === 507;

export const httpErrorMessage = (status: number, statusText: string): string => {
  const mapped = mapHttpStatusToError(status, statusText);
  return mapped?.message ?? `HTTP ${status}`;
};

export const preserveCause = (error: WebDavError, cause: unknown): WebDavError =>
  new WebDavError(error.code, error.message, { status: error.status, cause });

export const isWebDavErrorCode = (value: string): value is WebDavErrorCode =>
  Object.prototype.hasOwnProperty.call(HTTP_ERROR_MESSAGES, value);
