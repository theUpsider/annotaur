import { describe, expect, it } from 'vitest';
import { WebDavError } from './types.js';

describe('WebDAV types', () => {
  it('WebDavError carries code status and cause', () => {
    /** @requirement FR-049 */
    const cause = new Error('inner');
    const error = new WebDavError('conflict', 'safe message', { status: 409, cause });
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('conflict');
    expect(error.status).toBe(409);
    expect(error.cause).toBe(cause);
  });
});
