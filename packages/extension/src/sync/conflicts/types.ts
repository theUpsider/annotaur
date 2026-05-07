// @requirement FR-101 FR-102 FR-103 FR-104 FR-105 FR-106 FR-107 FR-108 A11Y-020 A11Y-021

import type { Annotation, AnnotationPatch } from '@shared/index.js';

import type { SyncResourceKind, SyncResourceState } from '@/sync/engine/state/sync-metadata.js';

export type ConflictResolution = 'keep-local' | 'keep-remote' | 'merge';

export type ResolutionFailureReason =
  | 'not-found'
  | 'storage-error'
  | 'sync-error'
  | 'merge-not-batchable';

export type ResolutionOutcome =
  | {
      readonly ok: true;
      readonly resolvedAt: number;
    }
  | {
      readonly ok: false;
      readonly reason: Exclude<ResolutionFailureReason, 'merge-not-batchable'>;
      readonly details?: string;
    };

export type ConflictSnapshot = Annotation | Record<string, unknown> | null;

export type ConflictView = {
  readonly resourceKind: SyncResourceKind;
  readonly resourceId: string;
  readonly localChecksum: string;
  readonly remoteChecksum: string;
  readonly localETag?: string;
  readonly remoteETag: string;
  readonly detectedAt: number;
  readonly localUpdatedAt: number;
  readonly remoteUpdatedAt: number;
  readonly localSnapshot: ConflictSnapshot;
  readonly remoteSnapshot: ConflictSnapshot;
  readonly metadata: SyncResourceState;
};

export type MergeInput = {
  readonly resourceId: string;
  readonly resourceKind?: SyncResourceKind;
  readonly baseLocal?: ConflictSnapshot;
  readonly baseRemote?: ConflictSnapshot;
  readonly mergedPayload: AnnotationPatch | Annotation | Record<string, unknown>;
};

export type ConflictResolvedEvent = {
  readonly type: 'conflict.resolved';
  readonly id: string;
  readonly resolution: ConflictResolution;
  readonly resolvedAt: number;
};

export type ConflictResolverEventMap = {
  readonly 'conflict.resolved': ConflictResolvedEvent;
};

export type ConflictResolverListener<Type extends keyof ConflictResolverEventMap> = (
  event: ConflictResolverEventMap[Type],
) => void;

export type BatchResolutionFailure = {
  readonly id: string;
  readonly reason: ResolutionFailureReason;
  readonly details?: string;
};

export type BatchResolutionResult = {
  readonly resolved: readonly string[];
  readonly failed: readonly BatchResolutionFailure[];
};

export type ConflictListRequest = {
  readonly includeSnapshots?: boolean;
};

export type ConflictResolveRequest = {
  readonly id: string;
  readonly resolution: ConflictResolution;
  readonly mergedPayload?: MergeInput['mergedPayload'];
};

export type ConflictResolveBatchRequest = {
  readonly ids: readonly string[];
  readonly resolution: Exclude<ConflictResolution, 'merge'> | ConflictResolution;
};

export type ConflictChangeEventPayload = {
  readonly count: number;
};

export type ConflictResolverEngine = {
  readonly runOnce?: (reason: string) => Promise<unknown>;
  readonly runNow?: (reason?: string) => Promise<unknown>;
};

export type ConflictAnnotationsService = {
  readonly get: (id: Annotation['id']) => Promise<Annotation | null>;
  readonly update: (
    id: Annotation['id'],
    patch: AnnotationPatch,
    options?: { readonly origin?: 'sync' | 'user' | 'undo' | 'redo' },
  ) => Promise<Annotation>;
  readonly restore: (
    id: Annotation['id'],
    options?: { readonly origin?: 'sync' | 'user' | 'undo' | 'redo' },
  ) => Promise<Annotation>;
  readonly restoreSnapshot?: (
    annotation: Annotation,
    options?: { readonly origin?: 'sync' | 'user' | 'undo' | 'redo' },
  ) => Promise<Annotation>;
};

export type ConflictClock = {
  readonly now: () => number;
};

export const CONFLICT_RESOLUTIONS = ['keep-local', 'keep-remote', 'merge'] as const;

export const RESOLUTION_FAILURE_REASONS = [
  'not-found',
  'storage-error',
  'sync-error',
  'merge-not-batchable',
] as const;

export const isConflictResolution = (value: unknown): value is ConflictResolution =>
  typeof value === 'string' && CONFLICT_RESOLUTIONS.includes(value as ConflictResolution);

export const isBatchableResolution = (
  value: ConflictResolution,
): value is Exclude<ConflictResolution, 'merge'> =>
  value === 'keep-local' || value === 'keep-remote';

export const conflictResolutionLabel = (resolution: ConflictResolution): string =>
  resolution
    .split('-')
    .map((part) => `${part[0]?.toLocaleUpperCase() ?? ''}${part.slice(1)}`)
    .join(' ');

export const resolutionSucceeded = (
  outcome: ResolutionOutcome,
): outcome is Extract<ResolutionOutcome, { readonly ok: true }> => outcome.ok;
