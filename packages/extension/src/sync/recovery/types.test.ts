import { describe, expect, it } from 'vitest';

import { makeAnnotation } from '../../../tests/unit/storage/helpers.js';
import {
  RECOVERY_SNAPSHOT_CAPACITY,
  recoveryRestoreModeLabel,
  recoverySnapshotReasonLabel,
  summarizeRecoverySnapshot,
} from './types.js';

describe('recovery types helpers', () => {
  it('summarizes snapshot counts and labels reasons and modes', () => {
    /** @requirement FR-176 FR-177 NFR-078 */
    const summary = summarizeRecoverySnapshot({
      id: 'rec',
      createdAt: 1,
      reason: 'pre-push',
      annotations: [makeAnnotation(1)],
      documents: [],
      tags: [],
      sizeBytes: 10,
    });
    expect(summary.annotationCount).toBe(1);
    expect(RECOVERY_SNAPSHOT_CAPACITY).toBe(5);
    expect(recoverySnapshotReasonLabel('pre-push')).toContain('sync');
    expect(recoverySnapshotReasonLabel('manual')).toContain('Manual');
    expect(recoveryRestoreModeLabel('replace')).toContain('Replace');
    expect(recoveryRestoreModeLabel('merge')).toContain('Merge');
  });
});
