import { describe, expect, it } from 'vitest';

import { levenshtein } from './levenshtein.js';

describe('levenshtein', () => {
  it('returns zero for identical strings', () => {
    expect(levenshtein('annotation', 'annotation')).toBe(0);
  });

  it('handles empty strings', () => {
    expect(levenshtein('', '')).toBe(0);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('abc', '')).toBe(3);
  });

  it('handles classic edit-distance examples', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('flaw', 'lawn')).toBe(2);
    expect(levenshtein('ab', 'ac')).toBe(1);
    expect(levenshtein('ab', 'a')).toBe(1);
    expect(levenshtein('a', 'ab')).toBe(1);
  });

  it('counts full replacement cost', () => {
    expect(levenshtein('abc', 'xyz')).toBe(3);
  });
});
