import type { Anchor, AnchorBundle } from '@shared/anchor.js';
import { describe, expect, it } from 'vitest';

import { describeRange } from './describe.js';
import { resolveAnchor } from './resolve.js';
import { rangeForOffsets, textForRange } from './text-projection.js';

const load = (html: string): Document => {
  document.body.innerHTML = html;
  return document;
};

const rangeForText = (doc: Document, start: number, end: number): Range => {
  const range = rangeForOffsets(doc, start, end);
  expect(range).not.toBeNull();
  return range as Range;
};

const anchorAt = (bundle: AnchorBundle, index: number): Anchor => {
  const anchor = bundle[index];
  expect(anchor).toBeDefined();
  return anchor as Anchor;
};

describe('resolveAnchor', () => {
  it('prefers text-quote over later exact strategies', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const bundle = describeRange(rangeForText(doc, 0, 11), doc);

    const resolved = resolveAnchor(bundle, doc);
    expect(resolved?.strategy).toBe('text-quote');
    expect(resolved?.confidence).toBe('exact');
  });

  it('falls back to text-position when text quote is absent', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const bundle = describeRange(rangeForText(doc, 0, 5), doc);
    const withoutQuote = [anchorAt(bundle, 1), anchorAt(bundle, 2)] as const satisfies AnchorBundle;

    const resolved = resolveAnchor(withoutQuote, doc);
    expect(resolved?.strategy).toBe('text-position');
    expect(resolved ? textForRange(doc, resolved.range) : null).toBe('Hello');
  });

  it('falls back to range when earlier exact strategies fail', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const bundle = describeRange(rangeForText(doc, 6, 11), doc);
    const brokenEarlier = [
      { kind: 'text-quote', exact: 'world', prefix: 'Missing ', suffix: '' },
      { kind: 'text-position', start: 0, end: 5 },
      anchorAt(bundle, 2),
    ] as const satisfies AnchorBundle;

    const resolved = resolveAnchor(brokenEarlier, doc);
    expect(resolved?.strategy).toBe('range');
    expect(resolved ? textForRange(doc, resolved.range) : null).toBe('world');
  });

  it('returns null when no strategy exactly or fuzzily resolves', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const bundle = describeRange(rangeForText(doc, 0, 5), doc);
    const missing = load('<main><p>Gone</p></main>');

    expect(resolveAnchor(bundle, missing)).toBeNull();
  });
});
