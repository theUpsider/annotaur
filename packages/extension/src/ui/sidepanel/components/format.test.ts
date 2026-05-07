// @requirement FR-007 FR-008

import { describe, expect, it } from 'vitest';
import { formatRelative, truncate } from './format.js';

describe('side panel format helpers', () => {
  it('formats sub-minute times as just now', () => {
    /** @requirement FR-008 */
    expect(formatRelative(1_000, 30_000)).toBe('just now');
  });
  it('formats minutes and hours', () => {
    /** @requirement FR-007 */
    expect(formatRelative(0, 120_000)).toBe('2m ago');
    expect(formatRelative(0, 7_200_000)).toBe('2h ago');
  });
  it('formats days before falling back to date', () => {
    /** @requirement FR-007 */
    expect(formatRelative(0, 172_800_000)).toBe('2d ago');
    expect(
      formatRelative('2026-05-01T00:00:00.000Z', Date.parse('2026-05-20T00:00:00.000Z')),
    ).toContain('May');
  });
  it('truncates long text with an ellipsis', () => {
    /** @requirement FR-010 */
    expect(truncate('abcdef', 4)).toBe('abc…');
  });
  it('does not truncate text below the maximum', () => {
    /** @requirement FR-010 */
    expect(truncate('short', 10)).toBe('short');
  });
  it('trims trailing whitespace before the ellipsis', () => {
    /** @requirement FR-010 */
    expect(truncate('abc   def', 7)).toBe('abc…');
  });
  it('accepts ISO timestamps for recent relative labels', () => {
    /** @requirement FR-008 */
    expect(formatRelative('2026-05-07T11:59:00.000Z', Date.parse('2026-05-07T12:00:00.000Z'))).toBe(
      '1m ago',
    );
  });
  it('clamps future timestamps to just now', () => {
    /** @requirement FR-008 */
    expect(formatRelative(10_000, 1_000)).toBe('just now');
  });
  it('handles very small truncation limits safely', () => {
    /** @requirement FR-010 */
    expect(truncate('abcdef', 1)).toBe('…');
  });
  it('formats six days as relative days', () => {
    /** @requirement FR-007 */
    expect(formatRelative(0, 6 * 24 * 60 * 60 * 1000)).toBe('6d ago');
  });
});
