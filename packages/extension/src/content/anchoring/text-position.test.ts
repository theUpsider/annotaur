import { describe, expect, it } from 'vitest';

import {
  describe as describeTextPosition,
  resolve as resolveTextPosition,
} from './text-position.js';
import { InvalidRangeError } from './text-quote.js';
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

describe('text position anchors', () => {
  it('describes and resolves a normalized document text offset range', () => {
    const doc = load('<main><p>Hello <em>world</em> foo</p></main>');
    const range = rangeForText(doc, 2, 14);
    const anchor = describeTextPosition(range, doc);

    expect(anchor).toEqual({ kind: 'text-position', start: 2, end: 14 });
    const resolved = resolveTextPosition(anchor, doc, 'llo world fo');
    expect(resolved ? textForRange(doc, resolved) : null).toBe('llo world fo');
  });

  it('round-trips across element mutations when document text is unchanged', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const anchor = describeTextPosition(rangeForText(doc, 0, 11), doc);
    const mutated = load('<main><span></span><p>Hello <em>world</em></p></main>');

    expect(resolveTextPosition(anchor, mutated, 'Hello world')).not.toBeNull();
  });

  it('returns null when expected text does not match or offsets are invalid', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const anchor = { kind: 'text-position', start: 0, end: 5 } as const;

    expect(resolveTextPosition(anchor, doc, 'world')).toBeNull();
    expect(resolveTextPosition({ kind: 'text-position', start: 0, end: 99 }, doc)).toBeNull();
    expect(resolveTextPosition({ kind: 'text-position', start: 5, end: 1 }, doc)).toBeNull();
  });

  it('throws InvalidRangeError for collapsed ranges and empty documents', () => {
    const doc = load('<main><p>Hello</p></main>');
    const range = rangeForText(doc, 0, 1);
    range.collapse(true);
    expect(() => describeTextPosition(range, doc)).toThrow(InvalidRangeError);

    const empty = load('<main><script>hidden</script></main>');
    expect(resolveTextPosition({ kind: 'text-position', start: 0, end: 1 }, empty)).toBeNull();
  });
});
