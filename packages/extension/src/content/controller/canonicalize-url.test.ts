import { describe, expect, it, vi } from 'vitest';

import { canonicalizeContentUrl } from './canonicalize-url.js';

describe('canonicalizeContentUrl', () => {
  it('uses shared canonicalization semantics', () => {
    expect(canonicalizeContentUrl('HTTPS://Example.COM/path/?b=2&a=1#frag')).toBe(
      'https://example.com/path?a=1&b=2',
    );
  });

  it('falls back to local canonicalization if shared parsing fails once', async () => {
    vi.resetModules();
    vi.doMock('@shared/document.js', () => ({
      canonicalizeUrl: (raw: string) => {
        if (raw.includes('fallback')) {
          throw new Error('shared failed');
        }
        return raw;
      },
    }));
    const { canonicalizeContentUrl: fallbackCanonicalize } = await import('./canonicalize-url.js');

    expect(fallbackCanonicalize('HTTPS://Example.COM/fallback/?b=2#frag')).toBe(
      'https://example.com/fallback?b=2',
    );
    expect(fallbackCanonicalize('HTTPS://Example.COM/fallback///?b=2#frag')).toBe(
      'https://example.com/fallback?b=2',
    );
    vi.doUnmock('@shared/document.js');
  });
});
