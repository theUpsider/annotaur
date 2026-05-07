// @requirement FR-012 FR-013 FR-157 FR-158 FR-164 FR-165 FR-166

import { describe, expect, it } from 'vitest';

import { cssSelector, isValidAnchor, isValidAnchorBundle, type AnchorBundle } from './anchor.js';

describe('anchor validators', () => {
  it('accepts all supported anchor shapes', () => {
    expect(isValidAnchor({ kind: 'text-quote', exact: 'hello', prefix: 'a ', suffix: ' b' })).toBe(
      true,
    );
    expect(isValidAnchor({ kind: 'text-position', start: 1, end: 4 })).toBe(true);
    expect(
      isValidAnchor({
        kind: 'range',
        startSelector: cssSelector('p:first-child'),
        startOffset: 0,
        endSelector: cssSelector('p:last-child'),
        endOffset: 5,
      }),
    ).toBe(true);
    expect(isValidAnchor({ kind: 'fragment', selector: cssSelector('#target') })).toBe(true);
  });

  it('rejects malformed anchors', () => {
    expect(isValidAnchor(null)).toBe(false);
    expect(isValidAnchor({ kind: 'text-quote', exact: '', prefix: '', suffix: '' })).toBe(false);
    expect(isValidAnchor({ kind: 'text-position', start: 4, end: 1 })).toBe(false);
    expect(isValidAnchor({ kind: 'text-position', start: 0.5, end: 1 })).toBe(false);
    expect(isValidAnchor({ kind: 'fragment', selector: '' })).toBe(false);
    expect(isValidAnchor({ kind: 'unknown' })).toBe(false);
  });

  it('requires non-empty bundles', () => {
    expect(isValidAnchorBundle([])).toBe(false);
    expect(isValidAnchorBundle([{ kind: 'fragment', selector: cssSelector('#x') }])).toBe(true);
  });

  it('requires a text quote to be first when present', () => {
    const canonicalFirst = [
      { kind: 'text-quote', exact: 'hello', prefix: '', suffix: '' },
      { kind: 'fragment', selector: cssSelector('#x') },
    ] as const satisfies AnchorBundle;
    const quoteSecond = [
      { kind: 'fragment', selector: cssSelector('#x') },
      { kind: 'text-quote', exact: 'hello', prefix: '', suffix: '' },
    ];

    expect(isValidAnchorBundle(canonicalFirst)).toBe(true);
    expect(isValidAnchorBundle(quoteSecond)).toBe(false);
  });
});
