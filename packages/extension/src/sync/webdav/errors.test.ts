import { describe, expect, it } from 'vitest';
import {
  httpErrorMessage,
  isWebDavErrorCode,
  mapAbortToError,
  mapFetchExceptionToError,
  mapHttpStatusToError,
  preserveCause,
  shouldRetryStatus,
  shouldThrowImmediately,
  statusIndicatesAuthentication,
  statusIndicatesCapacityFailure,
  statusIndicatesMissingResource,
  statusIndicatesOptimisticConflict,
  statusIndicatesPermanentClientFailure,
  statusIndicatesPermission,
  toWebDavError,
} from './errors.js';
import { WebDavError } from './types.js';

describe('WebDAV error mapping', () => {
  it('returns null for 2xx', () => expect(mapHttpStatusToError(204, 'No Content')).toBeNull());
  it('maps 401 to auth', () =>
    expect(mapHttpStatusToError(401, 'Unauthorized')?.code).toBe('auth'));
  it('maps 403 to forbidden', () =>
    expect(mapHttpStatusToError(403, 'Forbidden')?.code).toBe('forbidden'));
  it('maps 404 to notFound', () =>
    expect(mapHttpStatusToError(404, 'Missing')?.code).toBe('notFound'));
  it('maps 409 to conflict', () =>
    expect(mapHttpStatusToError(409, 'Conflict')?.code).toBe('conflict'));
  it('maps 412 to precondition', () =>
    expect(mapHttpStatusToError(412, 'Precondition')?.code).toBe('precondition'));
  it('maps 405 to methodNotAllowed', () =>
    expect(mapHttpStatusToError(405, 'No')?.code).toBe('methodNotAllowed'));
  it('maps 423 to serverError', () =>
    expect(mapHttpStatusToError(423, 'Locked')?.code).toBe('serverError'));
  it('maps 429 to serverError', () =>
    expect(mapHttpStatusToError(429, 'Slow')?.code).toBe('serverError'));
  it('maps 5xx to serverError', () =>
    expect(mapHttpStatusToError(503, 'Down')?.code).toBe('serverError'));
  it('maps 507 to quota', () => expect(mapHttpStatusToError(507, 'Full')?.code).toBe('quota'));
  it('maps fetch TypeError to network', () =>
    expect(mapFetchExceptionToError(new TypeError('x')).code).toBe('network'));
  it('maps AbortError without timeout to network', () =>
    expect(mapAbortToError(new DOMException('x', 'AbortError'), false).code).toBe('network'));
  it('maps AbortError with timeout flag to timeout', () =>
    expect(mapAbortToError(new DOMException('x', 'AbortError'), true).code).toBe('timeout'));
  it('classifies common status helpers', () => {
    expect(statusIndicatesAuthentication(401)).toBe(true);
    expect(statusIndicatesPermission(403)).toBe(true);
    expect(statusIndicatesMissingResource(404)).toBe(true);
    expect(statusIndicatesOptimisticConflict(412)).toBe(true);
    expect(statusIndicatesCapacityFailure(507)).toBe(true);
  });
  it('formats HTTP error message', () =>
    expect(httpErrorMessage(404, 'Missing')).toContain('HTTP 404'));
  it('preserves a replacement cause', () =>
    expect(preserveCause(new WebDavError('auth', 'x'), 'cause').cause).toBe('cause'));
  it('checks WebDAV error code strings', () => expect(isWebDavErrorCode('quota')).toBe(true));
  it('classifies retry and immediate throw statuses', () => {
    expect(shouldRetryStatus(408)).toBe(true);
    expect(shouldRetryStatus(501)).toBe(false);
    expect(shouldThrowImmediately(412)).toBe(true);
    expect(shouldThrowImmediately(503)).toBe(false);
  });
  it('converts existing and arbitrary exceptions to WebDavError', () => {
    const existing = new WebDavError('quota', 'full');
    expect(toWebDavError(existing)).toBe(existing);
    expect(toWebDavError('x').code).toBe('network');
  });
  it('classifies permanent client failures', () =>
    expect(statusIndicatesPermanentClientFailure(400)).toBe(true));
});
