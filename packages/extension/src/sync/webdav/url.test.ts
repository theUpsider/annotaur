import { describe, expect, it } from 'vitest';
import { joinPath, lastPathSegment, validateBaseUrl } from './url.js';

describe('WebDAV URL helpers', () => {
  it('accepts https', () => expect(validateBaseUrl('https://dav.example/root').ok).toBe(true));
  it('rejects http by default', () =>
    expect(validateBaseUrl('http://dav.example/root').ok).toBe(false));
  it('permits http with allowInsecure', () =>
    expect(validateBaseUrl('http://dav.example/root', { allowInsecure: true }).ok).toBe(true));
  it('normalizes trailing slash', () =>
    expect(validateBaseUrl('https://dav.example/root')).toMatchObject({
      normalized: 'https://dav.example/root/',
    }));
  it('rejects fragments', () =>
    expect(validateBaseUrl('https://dav.example/root#x').ok).toBe(false));
  it('encodes spaces and unicode path components', () =>
    expect(joinPath('https://dav.example/root/', 'a b/é.txt')).toBe(
      'https://dav.example/root/a%20b/%C3%A9.txt',
    ));
  it('throws when traversal escapes base', () =>
    expect(() => joinPath('https://dav.example/root/', '../x')).toThrow(/escapes/));
  it('decodes last segment', () =>
    expect(lastPathSegment('https://dav.example/root/a%20b/%C3%A9.txt')).toBe('é.txt'));
  it('treats leading slash as relative to base', () =>
    expect(joinPath('https://dav.example/base/', '/child')).toBe('https://dav.example/base/child'));
});
