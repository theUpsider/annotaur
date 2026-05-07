import { describe, expect, it } from 'vitest';
import {
  authorizationHeaders,
  basicAuthHeader,
  credentialSummary,
  hasCredentials,
  safeMaskCreds,
} from './auth.js';

describe('WebDAV auth helpers', () => {
  it('encodes ASCII credentials', () =>
    expect(basicAuthHeader('user', 'pass')).toBe('Basic dXNlcjpwYXNz'));
  it('encodes UTF-8 credentials', () =>
    expect(basicAuthHeader('é', 'p')).toBe(`Basic ${btoa('Ã©:p')}`));
  it('redacts credentials for safe diagnostics', () =>
    expect(safeMaskCreds({ url: 'https://dav', username: 'u', password: 'p' })).toEqual({
      url: 'https://dav',
      username: '***',
      password: '***',
    }));
  it('summarizes credential presence without values', () =>
    expect(credentialSummary({ url: 'https://dav', username: 'u', password: 'p' })).toEqual({
      url: 'https://dav',
      hasUsername: true,
      hasPassword: true,
    }));
  it('reports credential shape as present', () =>
    expect(hasCredentials({ url: 'https://dav', username: '', password: '' })).toBe(true));
  it('creates authorization Headers', () =>
    expect(
      authorizationHeaders({ url: 'https://dav', username: 'user', password: 'pass' }).get(
        'Authorization',
      ),
    ).toBe('Basic dXNlcjpwYXNz'));
});
