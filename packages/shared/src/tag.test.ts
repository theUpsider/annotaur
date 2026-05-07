// @requirement FR-059 FR-063

import { describe, expect, it } from 'vitest';

import { isValidTagName } from './tag.js';

describe('isValidTagName', () => {
  it('accepts trimmed names with length 1 through 32', () => {
    expect(isValidTagName(' tag ')).toBe(true);
    expect(isValidTagName('a'.repeat(32))).toBe(true);
  });

  it('rejects empty or too-long names', () => {
    expect(isValidTagName('')).toBe(false);
    expect(isValidTagName('   ')).toBe(false);
    expect(isValidTagName('a'.repeat(33))).toBe(false);
  });

  it('rejects ASCII control characters', () => {
    expect(isValidTagName('bad\nname')).toBe(false);
    expect(isValidTagName('bad\u007Fname')).toBe(false);
  });
});
