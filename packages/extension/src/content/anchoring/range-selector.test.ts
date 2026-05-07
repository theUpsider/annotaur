import { cssSelector } from '@shared/anchor.js';
import { describe, expect, it } from 'vitest';

import {
  describe as describeRangeSelector,
  resolve as resolveRangeSelector,
} from './range-selector.js';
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

describe('range selector anchors', () => {
  it('round-trips a range within one text node', () => {
    const doc = load('<main><article><p>Hello world</p></article></main>');
    const anchor = describeRangeSelector(rangeForText(doc, 6, 11), doc);

    expect(anchor).toEqual({
      kind: 'range',
      startSelector: 'p:nth-of-type(1)',
      startOffset: 6,
      endSelector: 'p:nth-of-type(1)',
      endOffset: 11,
    });

    const resolved = resolveRangeSelector(anchor, doc, 'world');
    expect(resolved ? textForRange(doc, resolved) : null).toBe('world');
  });

  it('round-trips across element boundaries and nested text nodes', () => {
    const doc = load('<main><p>Hello <em>world</em></p><p>Second paragraph</p></main>');
    const anchor = describeRangeSelector(rangeForText(doc, 3, 18), doc);
    const resolved = resolveRangeSelector(anchor, doc, 'lo world Second');

    expect(resolved ? textForRange(doc, resolved) : null).toBe('lo world Second');
  });

  it('fails when nth-of-type selectors shift to different text', () => {
    const doc = load('<main><article><p>Target quote</p></article></main>');
    const anchor = describeRangeSelector(rangeForText(doc, 0, 12), doc);
    const mutated = load('<main><article><p>Inserted text</p><p>Target quote</p></article></main>');

    expect(resolveRangeSelector(anchor, mutated, 'Target quote')).toBeNull();
  });

  it('returns null for missing selectors and offset overflow', () => {
    const doc = load('<main><p>Hello</p></main>');

    expect(
      resolveRangeSelector(
        {
          kind: 'range',
          startSelector: cssSelector('#missing'),
          startOffset: 0,
          endSelector: cssSelector('#missing'),
          endOffset: 1,
        },
        doc,
      ),
    ).toBeNull();
    expect(
      resolveRangeSelector(
        {
          kind: 'range',
          startSelector: cssSelector('p:nth-of-type(1)'),
          startOffset: 0,
          endSelector: cssSelector('p:nth-of-type(1)'),
          endOffset: 99,
        },
        doc,
      ),
    ).toBeNull();
    expect(
      resolveRangeSelector(
        {
          kind: 'range',
          startSelector: cssSelector('main:nth-of-type(1)'),
          startOffset: 0,
          endSelector: cssSelector('main:nth-of-type(1)'),
          endOffset: 0,
        },
        doc,
      ),
    ).toBeNull();
  });

  it('throws InvalidRangeError for collapsed ranges', () => {
    const doc = load('<main><p>Hello</p></main>');
    const range = rangeForText(doc, 0, 1);
    range.collapse(true);

    expect(() => describeRangeSelector(range, doc)).toThrow(InvalidRangeError);
  });
});
