/**
 * TextPosition anchors for host documents only; iframe contents are out of scope for v1.
 */

import type { Anchor } from '@shared/anchor.js';

import { InvalidRangeError } from './text-quote.js';
import { offsetsForRange, rangeForOffsets, textForRange } from './text-projection.js';

export type TextPositionAnchor = Extract<Anchor, { kind: 'text-position' }>;

export const describe = (range: Range, root: Document | Element = document): TextPositionAnchor => {
  const offsets = offsetsForRange(root, range);
  if (!offsets || offsets[0] === offsets[1]) {
    throw new InvalidRangeError();
  }

  return { kind: 'text-position', start: offsets[0], end: offsets[1] };
};

export const resolve = (
  anchor: TextPositionAnchor,
  root: Document | Element = document,
  expectedText?: string,
): Range | null => {
  const range = rangeForOffsets(root, anchor.start, anchor.end);
  if (!range) {
    return null;
  }

  return expectedText === undefined || textForRange(root, range) === expectedText ? range : null;
};
