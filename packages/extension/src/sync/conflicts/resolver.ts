// @requirement FR-101 FR-102 FR-103 FR-104 FR-105 FR-106 FR-107 FR-108 A11Y-021

import type { Annotation, AnnotationPatch } from '@shared/index.js';

import type {
  SyncMetadataRepository,
  SyncResourceState,
} from '@/sync/engine/state/sync-metadata.js';

import type {
  BatchResolutionResult,
  ConflictAnnotationsService,
  ConflictResolverEngine,
  ConflictResolverEventMap,
  ConflictResolverListener,
  ConflictResolution,
  ConflictSnapshot,
  ConflictView,
  MergeInput,
  ResolutionFailureReason,
  ResolutionOutcome,
} from './types.js';

export type ConflictResolverDeps = {
  readonly syncMetadata: SyncMetadataRepository;
  readonly annotationsService: ConflictAnnotationsService;
  readonly engine: ConflictResolverEngine;
  readonly clock?: { readonly now: () => number };
};

type ResolvedMemory = {
  readonly resolvedAt: number;
  readonly resolution: ConflictResolution;
};

export class ConflictResolver {
  readonly #events = new ResolverEvents();
  readonly #resolved = new Map<string, ResolvedMemory>();

  constructor(private readonly deps: ConflictResolverDeps) {}

  addEventListener<Type extends keyof ConflictResolverEventMap>(
    type: Type,
    listener: ConflictResolverListener<Type>,
  ): () => void {
    return this.#events.addEventListener(type, listener);
  }

  removeEventListener<Type extends keyof ConflictResolverEventMap>(
    type: Type,
    listener: ConflictResolverListener<Type>,
  ): void {
    this.#events.removeEventListener(type, listener);
  }

  async listConflictViews(): Promise<ConflictView[]> {
    const conflicts = await this.deps.syncMetadata.listConflicts();
    const views: ConflictView[] = [];
    for (const state of conflicts) {
      if (state.conflict === undefined) continue;
      views.push(await this.toView(state));
    }
    return views;
  }

  async resolveKeepLocal(resourceId: string): Promise<ResolutionOutcome> {
    return this.resolve(resourceId, 'keep-local', async (_state) => {
      await this.deps.syncMetadata.remove(resourceId);
      await this.runEngine('conflict-keep-local');
    });
  }

  async resolveKeepRemote(resourceId: string): Promise<ResolutionOutcome> {
    return this.resolve(resourceId, 'keep-remote', async (state) => {
      if (state.kind !== 'annotation') {
        await this.deps.syncMetadata.remove(resourceId);
        return;
      }
      const remote = annotationSnapshot(state.conflict?.remoteSnapshot);
      if (remote === null) throw new ResolverFailure('not-found', 'Remote snapshot is unavailable');
      const local = await this.deps.annotationsService.get(remote.id);
      if (local === null && this.deps.annotationsService.restoreSnapshot !== undefined) {
        await this.deps.annotationsService.restoreSnapshot(remote, { origin: 'sync' });
      } else if (local === null) {
        throw new ResolverFailure('not-found', `Local annotation not found: ${remote.id}`);
      } else if (remote.deletedAt !== null) {
        await this.deps.annotationsService.update(remote.id, toPatch(remote), { origin: 'sync' });
      } else if (local.deletedAt !== null) {
        await this.deps.annotationsService.restore(remote.id, { origin: 'sync' });
        await this.deps.annotationsService.update(remote.id, toPatch(remote), { origin: 'sync' });
      } else {
        await this.deps.annotationsService.update(remote.id, toPatch(remote), { origin: 'sync' });
      }
      await this.deps.syncMetadata.remove(resourceId);
    });
  }

  async resolveMerge(
    resourceId: string,
    mergedPayload: MergeInput['mergedPayload'],
  ): Promise<ResolutionOutcome> {
    return this.resolve(resourceId, 'merge', async (state) => {
      if (state.kind !== 'annotation') {
        await this.deps.syncMetadata.remove(resourceId);
        await this.runEngine('conflict-merge');
        return;
      }
      const patch = mergedPayloadToPatch(mergedPayload);
      await this.deps.annotationsService.update(resourceId as Annotation['id'], patch, {
        origin: 'user',
      });
      await this.deps.syncMetadata.remove(resourceId);
      await this.runEngine('conflict-merge');
    });
  }

  async resolveBatch(
    ids: readonly string[],
    resolution: ConflictResolution,
  ): Promise<BatchResolutionResult> {
    const resolved: string[] = [];
    const failed: Array<{ readonly id: string; readonly reason: ResolutionFailureReason }> = [];
    if (resolution === 'merge') {
      // Decision: merge is intentionally excluded from batch because every merge needs a distinct human-authored final payload.
      return {
        resolved,
        failed: ids.map((id) => ({ id, reason: 'merge-not-batchable' as const })),
      };
    }
    for (const id of ids) {
      const outcome =
        resolution === 'keep-local'
          ? await this.resolveKeepLocal(id)
          : await this.resolveKeepRemote(id);
      if (outcome.ok) resolved.push(id);
      else failed.push({ id, reason: outcome.reason });
    }
    return { resolved, failed };
  }

  private async resolve(
    resourceId: string,
    resolution: ConflictResolution,
    action: (state: SyncResourceState) => Promise<void>,
  ): Promise<ResolutionOutcome> {
    try {
      const state = await this.deps.syncMetadata.get(resourceId);
      if (state?.conflict === undefined) return this.idempotent(resourceId, resolution);
      await action(state);
      const resolvedAt = this.now();
      this.#resolved.set(resourceId, { resolvedAt, resolution });
      this.#events.dispatch({ type: 'conflict.resolved', id: resourceId, resolution, resolvedAt });
      return { ok: true, resolvedAt };
    } catch (error) {
      if (error instanceof ResolverFailure) return error.toOutcome();
      return classifyError(error);
    }
  }

  private idempotent(resourceId: string, resolution: ConflictResolution): ResolutionOutcome {
    const existing = this.#resolved.get(resourceId);
    if (existing !== undefined) return { ok: true, resolvedAt: existing.resolvedAt };
    const resolvedAt = this.now();
    this.#resolved.set(resourceId, { resolvedAt, resolution });
    return { ok: true, resolvedAt };
  }

  private async toView(state: SyncResourceState): Promise<ConflictView> {
    const local = state.kind === 'annotation' ? await this.getLocalAnnotation(state.id) : null;
    const remoteSnapshot = normalizeSnapshot(state.conflict?.remoteSnapshot);
    return {
      resourceKind: state.kind,
      resourceId: state.id,
      localChecksum: checksum(local),
      remoteChecksum: checksum(remoteSnapshot),
      ...(state.remoteEtag === undefined ? {} : { localETag: state.remoteEtag }),
      remoteETag: state.conflict?.remoteEtag ?? state.remoteEtag ?? 'unknown',
      detectedAt: state.conflict?.detectedAt ?? 0,
      localUpdatedAt: state.localUpdatedAt,
      remoteUpdatedAt: state.conflict?.remoteUpdatedAt ?? state.localUpdatedAt,
      localSnapshot: local,
      remoteSnapshot,
      metadata: state,
    };
  }

  private async getLocalAnnotation(id: string): Promise<Annotation | null> {
    return this.deps.annotationsService.get(id as Annotation['id']);
  }

  private async runEngine(reason: string): Promise<void> {
    try {
      if (this.deps.engine.runNow !== undefined) await this.deps.engine.runNow(reason);
      else if (this.deps.engine.runOnce !== undefined) await this.deps.engine.runOnce(reason);
    } catch (error) {
      throw new ResolverFailure('sync-error', errorMessage(error));
    }
  }

  private now(): number {
    return this.deps.clock?.now() ?? Date.now();
  }
}

class ResolverEvents {
  readonly #listeners = new Map<
    string,
    Set<(event: ConflictResolverEventMap[keyof ConflictResolverEventMap]) => void>
  >();
  addEventListener<Type extends keyof ConflictResolverEventMap>(
    type: Type,
    listener: ConflictResolverListener<Type>,
  ): () => void {
    const listeners = this.#listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(type, listeners);
    return () => this.removeEventListener(type, listener);
  }
  removeEventListener<Type extends keyof ConflictResolverEventMap>(
    type: Type,
    listener: ConflictResolverListener<Type>,
  ): void {
    this.#listeners.get(type)?.delete(listener);
  }
  dispatch(event: ConflictResolverEventMap[keyof ConflictResolverEventMap]): void {
    this.#listeners.get(event.type)?.forEach((listener) => listener(event));
  }
}

class ResolverFailure extends Error {
  constructor(
    readonly reason: Exclude<ResolutionFailureReason, 'merge-not-batchable'>,
    message: string,
  ) {
    super(message);
  }
  toOutcome(): ResolutionOutcome {
    return { ok: false, reason: this.reason, details: this.message };
  }
}

const normalizeSnapshot = (value: unknown): ConflictSnapshot => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return { value: value.toISOString() };
  if (typeof value === 'object' && !Array.isArray(value)) return value as ConflictSnapshot;
  return { value };
};

const annotationSnapshot = (value: unknown): Annotation | null => {
  const snapshot = normalizeSnapshot(value);
  if (snapshot !== null && isAnnotation(snapshot)) return snapshot;
  return null;
};

const isAnnotation = (value: ConflictSnapshot): value is Annotation =>
  value !== null &&
  typeof value.id === 'string' &&
  typeof value.documentId === 'string' &&
  (value.kind === 'highlight' || value.kind === 'note') &&
  typeof value.selectedText === 'string' &&
  typeof value.note === 'string' &&
  Array.isArray(value.tags);

const mergedPayloadToPatch = (payload: MergeInput['mergedPayload']): AnnotationPatch => {
  const record = payload as Partial<Annotation>;
  return {
    ...(record.kind === undefined ? {} : { kind: record.kind }),
    ...(record.color === undefined ? {} : { color: record.color }),
    ...(record.note === undefined ? {} : { note: record.note }),
    ...(record.tags === undefined ? {} : { tags: record.tags }),
    ...(record.anchors === undefined ? {} : { anchors: record.anchors }),
  };
};

const toPatch = (annotation: Annotation): AnnotationPatch => ({
  kind: annotation.kind,
  color: annotation.color,
  note: annotation.note,
  tags: annotation.tags,
  anchors: annotation.anchors,
});

const classifyError = (error: unknown): ResolutionOutcome => {
  const message = errorMessage(error);
  if (message.toLocaleLowerCase().includes('not found')) {
    return { ok: false, reason: 'not-found', details: message };
  }
  return { ok: false, reason: 'storage-error', details: message };
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Conflict resolution failed';

const checksum = (value: unknown): string => {
  const text = stableStringify(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
};
