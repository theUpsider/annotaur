// @requirement FR-176 FR-177 NFR-078

import type { Annotation, DocumentRef, Tag } from '@shared/index.js';

export type RecoverySnapshotReason = 'pre-push' | 'manual';

export type RecoveryRestoreMode = 'merge' | 'replace';

export interface RecoverySnapshot {
  readonly id: string;
  readonly createdAt: number;
  readonly reason: RecoverySnapshotReason;
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly tags: readonly Tag[];
  readonly sizeBytes: number;
}

export interface RecoverySnapshotInput {
  readonly reason: RecoverySnapshotReason;
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly tags: readonly Tag[];
}

export interface RecoverySnapshotRecordInput extends RecoverySnapshotInput {
  readonly createdAt?: number;
  readonly sizeBytes?: number;
}

export interface RecoverySnapshotSummary {
  readonly id: string;
  readonly createdAt: number;
  readonly reason: RecoverySnapshotReason;
  readonly annotationCount: number;
  readonly documentCount: number;
  readonly tagCount: number;
  readonly sizeBytes: number;
}

export interface RecoveryRestoreResult {
  readonly restored: number;
}

export interface RecoveryChangeEvent {
  readonly count: number;
}

export const RECOVERY_SNAPSHOT_CAPACITY = 5;

export const summarizeRecoverySnapshot = (snapshot: RecoverySnapshot): RecoverySnapshotSummary => ({
  id: snapshot.id,
  createdAt: snapshot.createdAt,
  reason: snapshot.reason,
  annotationCount: snapshot.annotations.length,
  documentCount: snapshot.documents.length,
  tagCount: snapshot.tags.length,
  sizeBytes: snapshot.sizeBytes,
});

export const recoverySnapshotReasonLabel = (reason: RecoverySnapshotReason): string =>
  reason === 'pre-push' ? 'Before sync push' : 'Manual snapshot';

export const recoveryRestoreModeLabel = (mode: RecoveryRestoreMode): string =>
  mode === 'replace' ? 'Replace existing data' : 'Merge with existing data';
