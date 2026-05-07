import { isValidAnchorBundle } from '@shared/anchor.js';
import { describe, expect, it } from 'vitest';

import { describeRange, InvalidRangeError } from './describe.js';
import { rangeForOffsets } from './text-projection.js';

const load = (html: string): Document => {
  document.body.innerHTML = html;
  return document;
};

describe('describeRange', () => {
  it('produces a valid bundle with all three strategies in priority order', () => {
    const doc = load('<main><p>Hello world</p></main>');
    const range = rangeForOffsets(doc, 0, 11);
    expect(range).not.toBeNull();

    const bundle = describeRange(range as Range, doc);
    expect(bundle.map((anchor) => anchor.kind)).toEqual(['text-quote', 'text-position', 'range']);
    expect(isValidAnchorBundle(bundle)).toBe(true);
  });

  it('throws InvalidRangeError for collapsed selections', () => {
    const doc = load('<main><p>Hello</p></main>');
    const range = rangeForOffsets(doc, 0, 1);
    expect(range).not.toBeNull();
    range?.collapse(true);

    expect(() => describeRange(range as Range, doc)).toThrow(InvalidRangeError);
  });
});
