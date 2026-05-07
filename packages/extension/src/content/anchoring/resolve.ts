/**
 * AnchorBundle resolution for host documents only; iframe contents are out of scope for v1.
 */

import type { AnchorBundle } from '@shared/anchor.js';

import { resolve as resolveRangeSelector } from './range-selector.js';
import { resolve as resolveTextPosition } from './text-position.js';
import { resolve as resolveTextQuote } from './text-quote.js';

export type ResolvedAnchor = {
  readonly range: Range;
  readonly strategy: 'text-quote' | 'text-position' | 'range';
  readonly confidence: 'exact' | 'fuzzy';
};

const exactText = (bundle: AnchorBundle): string | undefined =>
  bundle.find((anchor) => anchor.kind === 'text-quote')?.exact;

export const resolveAnchor = (
  bundle: AnchorBundle,
  root: Document | Element = document,
): ResolvedAnchor | null => {
  const expected = exactText(bundle);
  const textQuote = bundle.find((anchor) => anchor.kind === 'text-quote');
  if (textQuote) {
    const resolved = resolveTextQuote(textQuote, root);
    if (resolved) {
      return { range: resolved.range, strategy: 'text-quote', confidence: resolved.confidence };
    }
  }

  const textPosition = bundle.find((anchor) => anchor.kind === 'text-position');
  if (textPosition) {
    const range = resolveTextPosition(textPosition, root, expected);
    if (range) {
      return { range, strategy: 'text-position', confidence: 'exact' };
    }
  }

  const rangeAnchor = bundle.find((anchor) => anchor.kind === 'range');
  if (rangeAnchor) {
    const range = resolveRangeSelector(rangeAnchor, root, expected);
    if (range) {
      return { range, strategy: 'range', confidence: 'exact' };
    }
  }

  return null;
};
