// @requirement FR-037 FR-048 FR-133 FR-178 FR-179

import { describe, expect, it } from 'vitest';

import {
  AnnotaurError,
  DomainError,
  MessagingError,
  NetworkError,
  StorageError,
  SyncEnvelopeSchemaError,
} from './errors.js';

describe('AnnotaurError hierarchy', () => {
  it('preserves code, name, and instanceof chain', () => {
    const errors = [
      new DomainError('DOMAIN_INVALID', 'Domain failed'),
      new StorageError('STORAGE_FAILED', 'Storage failed'),
      new MessagingError('MESSAGE_FAILED', 'Message failed'),
      new SyncEnvelopeSchemaError('SYNC_INVALID', 'Sync failed'),
      new NetworkError('NETWORK_FAILED', 'Network failed'),
    ];

    for (const error of errors) {
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(AnnotaurError);
      expect(error.code).toMatch(/_/u);
      expect(error.name).toBe(error.constructor.name);
    }
  });

  it('propagates Error.cause', () => {
    const cause = new Error('root');
    const error = new NetworkError('NETWORK_FAILED', 'Network failed', { cause });

    expect(error.cause).toBe(cause);
  });
});
