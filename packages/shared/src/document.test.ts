// @requirement FR-014 FR-015 FR-155 FR-156 FR-163

import { describe, expect, it } from 'vitest';

import { canonicalizeUrl } from './document.js';

describe('canonicalizeUrl', () => {
  it('lowercases scheme and host and removes fragments', () => {
    expect(canonicalizeUrl('HTTPS://Example.COM/Path#section')).toBe('https://example.com/Path');
  });

  it('sorts query parameters alphabetically by key then value', () => {
    expect(canonicalizeUrl('https://example.com/page?b=2&a=2&a=1')).toBe(
      'https://example.com/page?a=1&a=2&b=2',
    );
  });

  it('removes trailing slashes from non-root paths', () => {
    expect(canonicalizeUrl('https://example.com/path///')).toBe('https://example.com/path');
  });

  it('preserves root slash', () => {
    expect(canonicalizeUrl('https://example.com/')).toBe('https://example.com/');
  });
});
