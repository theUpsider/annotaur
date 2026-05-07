/**
 * TextQuote anchors for host documents only; iframe contents are out of scope for v1.
 */

import type { Anchor } from '@shared/anchor.js';

import { levenshtein } from './levenshtein.js';
import { offsetsForRange, projectText, rangeForOffsets, textForRange } from './text-projection.js';

export type TextQuoteAnchor = Extract<Anchor, { kind: 'text-quote' }>;
export type TextQuoteResolution = {
  readonly range: Range;
  readonly confidence: 'exact' | 'fuzzy';
};

export const CONTEXT_WINDOW = 32;
export const FUZZY_RATIO = 0.05;
export const FUZZY_MAX_DISTANCE = 20;

export class InvalidRangeError extends Error {
  public constructor(message = 'Cannot describe a collapsed or empty range.') {
    super(message);
    this.name = 'InvalidRangeError';
  }
}

export const fuzzyDistanceLimit = (length: number): number =>
  Math.min(FUZZY_MAX_DISTANCE, Math.max(1, Math.floor(length * FUZZY_RATIO)));

const exactTextMatches = (root: Document | Element, range: Range, expected: string): boolean =>
  textForRange(root, range) === expected;

const contextMatches = (
  text: string,
  start: number,
  end: number,
  anchor: TextQuoteAnchor,
): boolean => {
  const prefixStart = Math.max(0, start - anchor.prefix.length);
  const suffixEnd = Math.min(text.length, end + anchor.suffix.length);
  return (
    text.slice(prefixStart, start) === anchor.prefix && text.slice(end, suffixEnd) === anchor.suffix
  );
};

const findExactOffsets = (
  text: string,
  anchor: TextQuoteAnchor,
): readonly [number, number] | null => {
  let from = 0;
  while (from <= text.length) {
    const start = text.indexOf(anchor.exact, from);
    if (start === -1) {
      return null;
    }

    const end = start + anchor.exact.length;
    if (contextMatches(text, start, end, anchor)) {
      return [start, end];
    }

    from = start + 1;
  }

  return null;
};

const findFuzzyOffsets = (
  text: string,
  anchor: TextQuoteAnchor,
): readonly [number, number] | null => {
  const limit = fuzzyDistanceLimit(anchor.exact.length);
  let best: { readonly start: number; readonly end: number; readonly distance: number } | null =
    null;
  const minLength = Math.max(1, anchor.exact.length - limit);
  const maxLength = anchor.exact.length + limit;

  for (let start = 0; start < text.length; start += 1) {
    for (
      let length = minLength;
      length <= maxLength && start + length <= text.length;
      length += 1
    ) {
      const end = start + length;
      if (!contextMatches(text, start, end, anchor)) {
        continue;
      }

      const distance = levenshtein(anchor.exact, text.slice(start, end));
      if (distance <= limit && (!best || distance < best.distance)) {
        best = { start, end, distance };
      }
    }
  }

  return best ? [best.start, best.end] : null;
};

export const describe = (range: Range, root: Document | Element = document): TextQuoteAnchor => {
  const offsets = offsetsForRange(root, range);
  if (!offsets) {
    throw new InvalidRangeError();
  }

  const projection = projectText(root);
  const [start, end] = offsets;
  const exact = projection.text.slice(start, end);
  if (exact.length === 0) {
    throw new InvalidRangeError();
  }

  return {
    kind: 'text-quote',
    exact,
    prefix: projection.text.slice(Math.max(0, start - CONTEXT_WINDOW), start),
    suffix: projection.text.slice(end, Math.min(projection.text.length, end + CONTEXT_WINDOW)),
  };
};

export const resolve = (
  anchor: TextQuoteAnchor,
  root: Document | Element = document,
): TextQuoteResolution | null => {
  const projection = projectText(root);
  if (projection.text.length === 0 || anchor.exact.length === 0) {
    return null;
  }

  const exactOffsets = findExactOffsets(projection.text, anchor);
  if (exactOffsets) {
    const range = rangeForOffsets(root, exactOffsets[0], exactOffsets[1]);
    return range && exactTextMatches(root, range, anchor.exact)
      ? { range, confidence: 'exact' }
      : null;
  }

  // Decision: allow fuzzy TextQuote recovery only inside the original prefix/suffix context,
  // with Levenshtein distance capped at 5% of quote length (min 1, max 20) to avoid loose matches.
  const fuzzyOffsets = findFuzzyOffsets(projection.text, anchor);
  if (!fuzzyOffsets) {
    return null;
  }

  const range = rangeForOffsets(root, fuzzyOffsets[0], fuzzyOffsets[1]);
  return range ? { range, confidence: 'fuzzy' } : null;
};
