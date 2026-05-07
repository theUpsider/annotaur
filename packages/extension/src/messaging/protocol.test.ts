import { describe, expect, it } from 'vitest';

import { DomainError, MessagingError } from '@shared/errors.js';

import {
  deserializeError,
  isWireEvent,
  isWireRequest,
  isWireResponse,
  serializeError,
  type SerializedError,
} from './protocol.js';
import { annotation } from '../../tests/fixtures/messages.js';

describe('messaging protocol', () => {
  it('serializes and deserializes MessagingError cause chains', () => {
    /** @requirement FR-133 NFR-001 */
    const original = new MessagingError('messaging/outer', 'Outer failed', {
      cause: new MessagingError('messaging/inner', 'Inner failed'),
    });

    const serialized = serializeError(original);
    const deserialized = deserializeError(serialized);

    expect(serialized).toEqual({
      name: 'MessagingError',
      message: 'Outer failed',
      code: 'messaging/outer',
      cause: {
        name: 'MessagingError',
        message: 'Inner failed',
        code: 'messaging/inner',
      },
    });
    expect(deserialized).toBeInstanceOf(MessagingError);
    expect(deserialized.code).toBe('messaging/outer');
    expect(deserialized.cause).toBeInstanceOf(MessagingError);
  });

  it('serializes and deserializes DomainError chains as MessagingError instances', () => {
    /** @requirement FR-037 FR-133 */
    const original = new DomainError('domain/invalid', 'Invalid domain state', {
      cause: new DomainError('domain/root', 'Root cause'),
    });

    const deserialized = deserializeError(serializeError(original));

    expect(deserialized).toBeInstanceOf(MessagingError);
    expect(deserialized.name).toBe('DomainError');
    expect(deserialized.code).toBe('domain/invalid');
    expect(deserialized.cause).toBeInstanceOf(MessagingError);
  });

  it('serializes plain Error and unknown values', () => {
    /** @requirement FR-133 */
    expect(serializeError(new Error('plain'))).toMatchObject({ name: 'Error', message: 'plain' });
    expect(serializeError('string failure')).toEqual({ name: 'Error', message: 'string failure' });
    expect(serializeError({ reason: 'unknown' })).toEqual({
      name: 'Error',
      message: 'Unknown error',
    });
  });

  it('rehydrates string causes', () => {
    /** @requirement FR-133 */
    const serialized: SerializedError = {
      name: 'Error',
      message: 'failed',
      code: 'messaging/failed',
      cause: 'string cause',
    };

    const error = deserializeError(serialized);

    expect(error.cause).toBe('string cause');
  });

  it('accepts valid wire envelopes', () => {
    /** @requirement FR-023 FR-034 */
    expect(
      isWireRequest({
        kind: 'annotaur:request',
        requestId: 'wire-1',
        payload: { type: 'annotations.list', requestId: 'payload-1', documentId: 'doc_1' },
      }),
    ).toBe(true);
    expect(
      isWireResponse({
        kind: 'annotaur:response',
        requestId: 'wire-1',
        ok: true,
        payload: { type: 'tags.list' },
      }),
    ).toBe(true);
    expect(
      isWireEvent({ kind: 'annotaur:event', payload: { type: 'annotation.created', annotation } }),
    ).toBe(true);
  });

  it('rejects malformed wire envelopes', () => {
    /** @requirement FR-023 FR-034 NFR-001 */
    expect(isWireRequest({ kind: 'annotaur:request', requestId: 1, payload: {} })).toBe(false);
    expect(
      isWireRequest({
        kind: 'annotaur:request',
        requestId: 'wire-1',
        payload: { type: 'tags.list' },
      }),
    ).toBe(false);
    expect(
      isWireResponse({
        kind: 'annotaur:response',
        requestId: 'wire-1',
        ok: false,
        error: { name: 'Error' },
      }),
    ).toBe(false);
    expect(
      isWireResponse({ kind: 'annotaur:response', requestId: 'wire-1', ok: 'yes', payload: {} }),
    ).toBe(false);
    expect(isWireEvent({ kind: 'annotaur:event', payload: { missing: 'type' } })).toBe(false);
    expect(isWireEvent(null)).toBe(false);
  });
});
