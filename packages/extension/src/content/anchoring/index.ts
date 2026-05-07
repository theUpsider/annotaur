export { describeRange, InvalidRangeError } from './describe.js';
export { levenshtein } from './levenshtein.js';
export { resolveAnchor, type ResolvedAnchor } from './resolve.js';
export { resolveSelector, resolvesUniquelyTo, selectorForElement } from './selector.js';
export {
  CONTEXT_WINDOW,
  FUZZY_MAX_DISTANCE,
  FUZZY_RATIO,
  fuzzyDistanceLimit,
} from './text-quote.js';
export {
  normalizeText,
  offsetsForRange,
  pointAtOffset,
  projectText,
  rangeForOffsets,
  textForRange,
  type TextPoint,
  type TextProjection,
} from './text-projection.js';
