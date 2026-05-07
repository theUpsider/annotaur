// @requirement FR-012 FR-013 FR-157 FR-158 FR-164 FR-165 FR-166

type CssSelectorBrand = { readonly __brand: 'CssSelector' };

export type CssSelector = string & CssSelectorBrand;

export const cssSelector = (raw: string): CssSelector => raw as CssSelector;

export type Anchor =
  | {
      readonly kind: 'text-quote';
      readonly exact: string;
      readonly prefix: string;
      readonly suffix: string;
    }
  | { readonly kind: 'text-position'; readonly start: number; readonly end: number }
  | {
      readonly kind: 'range';
      readonly startSelector: CssSelector;
      readonly startOffset: number;
      readonly endSelector: CssSelector;
      readonly endOffset: number;
    }
  | { readonly kind: 'fragment'; readonly selector: CssSelector };

export type AnchorBundle = readonly [Anchor, ...Anchor[]];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isCssSelector = (value: unknown): value is CssSelector =>
  typeof value === 'string' && value.trim().length > 0;

export const isValidAnchor = (value: unknown): value is Anchor => {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    return false;
  }

  switch (value.kind) {
    case 'text-quote':
      return (
        typeof value.exact === 'string' &&
        value.exact.length > 0 &&
        typeof value.prefix === 'string' &&
        typeof value.suffix === 'string'
      );
    case 'text-position':
      return (
        isNonNegativeInteger(value.start) &&
        isNonNegativeInteger(value.end) &&
        value.end >= value.start
      );
    case 'range':
      return (
        isCssSelector(value.startSelector) &&
        isNonNegativeInteger(value.startOffset) &&
        isCssSelector(value.endSelector) &&
        isNonNegativeInteger(value.endOffset)
      );
    case 'fragment':
      return isCssSelector(value.selector);
    default:
      return false;
  }
};

export const isValidAnchorBundle = (value: unknown): value is AnchorBundle => {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isValidAnchor)) {
    return false;
  }

  const textQuoteIndex = value.findIndex((anchor) => anchor.kind === 'text-quote');
  return textQuoteIndex === -1 || textQuoteIndex === 0;
};
