import { describe, expect, it } from 'vitest';

import {
  CONFLICT_RESOLUTIONS,
  RESOLUTION_FAILURE_REASONS,
  conflictResolutionLabel,
  isBatchableResolution,
  isConflictResolution,
  resolutionSucceeded,
} from './types.js';

describe('conflict type helpers', () => {
  it('exports the supported resolution literals', () => {
    /** @requirement FR-103 FR-104 FR-105 */
    expect(CONFLICT_RESOLUTIONS).toEqual(['keep-local', 'keep-remote', 'merge']);
    expect(RESOLUTION_FAILURE_REASONS).toContain('merge-not-batchable');
  });

  it('guards conflict resolution values', () => {
    /** @requirement FR-103 FR-104 FR-105 */
    expect(isConflictResolution('keep-local')).toBe(true);
    expect(isConflictResolution('discard')).toBe(false);
  });

  it('guards batchable resolutions', () => {
    /** @requirement FR-106 */
    expect(isBatchableResolution('keep-remote')).toBe(true);
    expect(isBatchableResolution('merge')).toBe(false);
  });

  it('formats resolution labels and narrows success outcomes', () => {
    /** @requirement A11Y-021 */
    expect(conflictResolutionLabel('keep-local')).toBe('Keep Local');
    expect(resolutionSucceeded({ ok: true, resolvedAt: 1 })).toBe(true);
    expect(resolutionSucceeded({ ok: false, reason: 'sync-error' })).toBe(false);
  });
});
