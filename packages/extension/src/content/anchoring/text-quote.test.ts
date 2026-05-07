import { describe, expect, it } from 'vitest';

import {
  CONTEXT_WINDOW,
  describe as describeTextQuote,
  FUZZY_MAX_DISTANCE,
  FUZZY_RATIO,
  fuzzyDistanceLimit,
  InvalidRangeError,
  resolve as resolveTextQuote,
} from './text-quote.js';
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

describe('text quote anchors', () => {
  it('describes exact text with 32-character prefix and suffix windows', () => {
    const doc = load(`<main><p>${'a'.repeat(40)}Hello world${'b'.repeat(40)}</p></main>`);
    const range = rangeForText(doc, 40, 51);

    expect(describeTextQuote(range, doc)).toEqual({
      kind: 'text-quote',
      exact: 'Hello world',
      prefix: 'a'.repeat(CONTEXT_WINDOW),
      suffix: 'b'.repeat(CONTEXT_WINDOW),
    });
  });

  it('resolves exact text and disambiguates duplicate quotes with context', () => {
    const doc = load('<main><p>Alpha target omega.</p><p>Beta target gamma.</p></main>');
    const range = rangeForText(
      doc,
      'Alpha target omega. '.length + 'Beta '.length,
      'Alpha target omega. '.length + 'Beta target'.length,
    );
    const anchor = describeTextQuote(range, doc);

    const resolved = resolveTextQuote(anchor, doc);
    expect(resolved?.confidence).toBe('exact');
    expect(resolved ? textForRange(doc, resolved.range) : null).toBe('target');
    expect(resolved?.range.startContainer.textContent).toBe('Beta target gamma.');
  });

  it('resolves selections with collapsed whitespace and line breaks', () => {
    const doc = load('<main><p>Hello\n   <em>world</em> foo</p></main>');
    const range = rangeForText(doc, 0, 'Hello world'.length);
    const anchor = describeTextQuote(range, doc);

    const mutated = load('<main><p>Hello <em>world</em> foo</p></main>');
    const resolved = resolveTextQuote(anchor, mutated);

    expect(resolved?.confidence).toBe('exact');
    expect(resolved ? textForRange(mutated, resolved.range) : null).toBe('Hello world');
  });

  it('accepts fuzzy matches at the documented threshold boundary', () => {
    expect(FUZZY_RATIO).toBe(0.05);
    expect(FUZZY_MAX_DISTANCE).toBe(20);
    expect(fuzzyDistanceLimit(20)).toBe(1);

    const doc = load('<main><p>Start Hello world End</p></main>');
    const anchor = describeTextQuote(rangeForText(doc, 6, 17), doc);
    const edited = load('<main><p>Start Hello wrld End</p></main>');

    const resolved = resolveTextQuote(anchor, edited);
    expect(resolved?.confidence).toBe('fuzzy');
    expect(resolved ? textForRange(edited, resolved.range) : null).toBe('Hello wrld');
  });

  it('rejects fuzzy candidates beyond the threshold', () => {
    const doc = load(`<main><p>Start ${'a'.repeat(40)} End</p></main>`);
    const anchor = describeTextQuote(rangeForText(doc, 6, 46), doc);
    const edited = load(`<main><p>Start ${'b'.repeat(3)}${'a'.repeat(37)} End</p></main>`);

    expect(fuzzyDistanceLimit(40)).toBe(2);
    expect(resolveTextQuote(anchor, edited)).toBeNull();
  });

  it('returns null for missing quotes and empty documents', () => {
    const doc = load('<main><p>Start Hello world End</p></main>');
    const anchor = describeTextQuote(rangeForText(doc, 6, 17), doc);

    expect(resolveTextQuote(anchor, load('<main><p>Gone</p></main>'))).toBeNull();
    expect(resolveTextQuote(anchor, load('<main><script>Hidden</script></main>'))).toBeNull();
  });

  it('throws InvalidRangeError for collapsed selections', () => {
    const doc = load('<main><p>Hello</p></main>');
    const range = rangeForText(doc, 0, 1);
    range.collapse(true);

    expect(() => describeTextQuote(range, doc)).toThrow(InvalidRangeError);
  });
});
