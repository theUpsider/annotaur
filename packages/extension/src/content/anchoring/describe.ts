/**
 * AnchorBundle description for host documents only; iframe contents are out of scope for v1.
 */

import type { AnchorBundle } from '@shared/anchor.js';

import { describe as describeRangeSelector } from './range-selector.js';
import { describe as describeTextPosition } from './text-position.js';
import { describe as describeTextQuote } from './text-quote.js';

export { InvalidRangeError } from './text-quote.js';

export const describeRange = (range: Range, root: Document | Element = document): AnchorBundle => [
  describeTextQuote(range, root),
  describeTextPosition(range, root),
  describeRangeSelector(range, root),
];
