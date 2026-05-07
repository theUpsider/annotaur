import { describe, expect, it, vi } from 'vitest';
import type { Annotation, AnnotationId } from '@shared/index.js';

import { annotation } from '../../../tests/fixtures/messages.js';
import type {
  SyncMetadataRepository,
  SyncResourceState,
} from '@/sync/engine/state/sync-metadata.js';
import { annotationPath } from '@/sync/engine/paths.js';

import { ConflictResolver } from './resolver.js';
import type { ConflictAnnotationsService } from './types.js';

describe('ConflictResolver', () => {
  it('lists conflict views with local and remote snapshots', async () => {
    /** @requirement FR-101 FR-102 FR-107 */
    const remote = ann({ note: 'remote' });
    const { resolver } = harness({ remote });
    const views = await resolver.listConflictViews();
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ resourceId: annotation.id, remoteETag: 'e-remote' });
    expect(views[0]?.localChecksum).not.toBe(views[0]?.remoteChecksum);
  });

  it('normalizes scalar and date remote snapshots in conflict views', async () => {
    /** @requirement FR-102 */
    const { resolver, states } = harness({ remoteSnapshot: 'remote text' });
    states.set('ann_date', conflictState('ann_date', new Date('2026-05-06T00:00:00.000Z')));
    const views = await resolver.listConflictViews();
    expect(views.find((view) => view.resourceId === annotation.id)?.remoteSnapshot).toEqual({
      value: 'remote text',
    });
    expect(views.find((view) => view.resourceId === 'ann_date')?.remoteSnapshot).toEqual({
      value: '2026-05-06T00:00:00.000Z',
    });
  });

  it('returns empty views when no conflicts exist', async () => {
    /** @requirement FR-101 */
    const { resolver, states } = harness();
    states.clear();
    await expect(resolver.listConflictViews()).resolves.toEqual([]);
  });

  it('keeps local by clearing conflict and running sync', async () => {
    /** @requirement FR-103 FR-108 */
    const { resolver, states, engine } = harness();
    await expect(resolver.resolveKeepLocal(annotation.id)).resolves.toMatchObject({ ok: true });
    expect(states.has(annotation.id)).toBe(false);
    expect(engine.runOnce).toHaveBeenCalledWith('conflict-keep-local');
  });

  it('does not rerun sync for idempotent keep local', async () => {
    /** @requirement FR-103 FR-107 */
    const { resolver, engine } = harness();
    const first = await resolver.resolveKeepLocal(annotation.id);
    const second = await resolver.resolveKeepLocal(annotation.id);
    expect(second).toEqual(first);
    expect(engine.runOnce).toHaveBeenCalledTimes(1);
  });

  it('emits one resolved event on keep local', async () => {
    /** @requirement FR-103 A11Y-021 */
    const { resolver } = harness();
    const listener = vi.fn();
    resolver.addEventListener('conflict.resolved', listener);
    await resolver.resolveKeepLocal(annotation.id);
    await resolver.resolveKeepLocal(annotation.id);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('removes a resolved event listener', async () => {
    /** @requirement A11Y-021 */
    const { resolver } = harness();
    const listener = vi.fn();
    resolver.addEventListener('conflict.resolved', listener)();
    await resolver.resolveKeepLocal(annotation.id);
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps remote by updating local as sync-origin without pushing', async () => {
    /** @requirement FR-104 */
    const remote = ann({ note: 'remote', color: 'blue' });
    const { resolver, service, engine, states } = harness({ remote });
    await expect(resolver.resolveKeepRemote(annotation.id)).resolves.toMatchObject({ ok: true });
    expect(service.update).toHaveBeenCalledWith(
      annotation.id,
      expect.objectContaining({ note: 'remote', color: 'blue' }),
      { origin: 'sync' },
    );
    expect(engine.runOnce).not.toHaveBeenCalled();
    expect(states.has(annotation.id)).toBe(false);
  });

  it('keeps remote by restoring a deleted local annotation first', async () => {
    /** @requirement FR-104 */
    const local = ann({ deletedAt: '2026-05-06T00:01:00.000Z' as Annotation['deletedAt'] });
    const { resolver, service } = harness({ local, remote: ann({ note: 'remote' }) });
    await resolver.resolveKeepRemote(annotation.id);
    expect(service.restore).toHaveBeenCalledWith(annotation.id, { origin: 'sync' });
  });

  it('keeps remote by restoring a missing local snapshot when service supports snapshots', async () => {
    /** @requirement FR-104 */
    const { resolver, service } = harness({ local: null, remote: ann({ note: 'remote' }) });
    await expect(resolver.resolveKeepRemote(annotation.id)).resolves.toMatchObject({ ok: true });
    expect(service.restoreSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ id: annotation.id }),
      {
        origin: 'sync',
      },
    );
  });

  it('returns not-found when keep remote lacks a usable snapshot', async () => {
    /** @requirement FR-104 */
    const { resolver } = harness({ remoteSnapshot: { value: 'not annotation' } });
    await expect(resolver.resolveKeepRemote(annotation.id)).resolves.toMatchObject({
      ok: false,
      reason: 'not-found',
    });
  });

  it('returns not-found when local is missing and no snapshot restore exists', async () => {
    /** @requirement FR-104 */
    const { resolver } = harness({
      local: null,
      remote: ann({ note: 'remote' }),
      snapshotRestore: false,
    });
    await expect(resolver.resolveKeepRemote(annotation.id)).resolves.toMatchObject({
      ok: false,
      reason: 'not-found',
    });
  });

  it('merges by applying user-origin patch and pushing', async () => {
    /** @requirement FR-105 FR-108 */
    const { resolver, service, engine } = harness();
    await expect(resolver.resolveMerge(annotation.id, { note: 'merged' })).resolves.toMatchObject({
      ok: true,
    });
    expect(service.update).toHaveBeenCalledWith(
      annotation.id,
      { note: 'merged' },
      { origin: 'user' },
    );
    expect(engine.runOnce).toHaveBeenCalledWith('conflict-merge');
  });

  it('merges an annotation payload by selecting editable fields', async () => {
    /** @requirement FR-105 */
    const { resolver, service } = harness();
    await resolver.resolveMerge(annotation.id, ann({ note: 'full', color: 'green' }));
    expect(service.update).toHaveBeenCalledWith(
      annotation.id,
      expect.objectContaining({ note: 'full', color: 'green' }),
      { origin: 'user' },
    );
  });

  it('merges an empty payload as an empty patch', async () => {
    /** @requirement FR-105 */
    const { resolver, service } = harness();
    await resolver.resolveMerge(annotation.id, { extra: 'ignored' });
    expect(service.update).toHaveBeenCalledWith(annotation.id, {}, { origin: 'user' });
  });

  it('returns sync-error when keep local push fails', async () => {
    /** @requirement FR-103 FR-108 */
    const { resolver, engine } = harness();
    engine.runOnce.mockRejectedValue(new Error('offline'));
    await expect(resolver.resolveKeepLocal(annotation.id)).resolves.toMatchObject({
      ok: false,
      reason: 'sync-error',
    });
  });

  it('returns storage-error when service update throws', async () => {
    /** @requirement FR-104 */
    const { resolver, service } = harness({ remote: ann({ note: 'remote' }) });
    service.update.mockRejectedValue(new Error('write failed'));
    await expect(resolver.resolveKeepRemote(annotation.id)).resolves.toMatchObject({
      ok: false,
      reason: 'storage-error',
    });
  });

  it('maps not found service errors to not-found reason', async () => {
    /** @requirement FR-104 */
    const { resolver, service } = harness({ remote: ann({ note: 'remote' }) });
    service.update.mockRejectedValue(new Error('Annotation not found'));
    await expect(resolver.resolveKeepRemote(annotation.id)).resolves.toMatchObject({
      ok: false,
      reason: 'not-found',
    });
  });

  it('batches keep local with mixed idempotent outcomes', async () => {
    /** @requirement FR-106 */
    const { resolver, states } = harness();
    states.set('ann_2', conflictState('ann_2', ann({ id: 'ann_2' as AnnotationId })));
    const result = await resolver.resolveBatch(
      [annotation.id, 'ann_missing', 'ann_2'],
      'keep-local',
    );
    expect(result.resolved).toEqual([annotation.id, 'ann_missing', 'ann_2']);
    expect(result.failed).toEqual([]);
  });

  it('batches keep remote with mixed failed outcome', async () => {
    /** @requirement FR-106 */
    const { resolver, states } = harness({ remote: ann({ note: 'remote' }) });
    states.set('ann_bad', conflictState('ann_bad', { value: 'not annotation' }));
    const result = await resolver.resolveBatch([annotation.id, 'ann_bad'], 'keep-remote');
    expect(result.resolved).toEqual([annotation.id]);
    expect(result.failed).toEqual([{ id: 'ann_bad', reason: 'not-found' }]);
  });

  it('rejects merge batch as non batchable', async () => {
    /** @requirement FR-106 */
    const { resolver } = harness();
    const result = await resolver.resolveBatch([annotation.id, 'ann_2'], 'merge');
    expect(result.resolved).toEqual([]);
    expect(result.failed).toEqual([
      { id: annotation.id, reason: 'merge-not-batchable' },
      { id: 'ann_2', reason: 'merge-not-batchable' },
    ]);
  });

  it('handles non-annotation remote conflicts by clearing only', async () => {
    /** @requirement FR-104 */
    const { resolver, states, service } = harness();
    states.set('doc_1', { ...conflictState('doc_1', { title: 'remote' }), kind: 'document' });
    await expect(resolver.resolveKeepRemote('doc_1')).resolves.toMatchObject({ ok: true });
    expect(service.update).not.toHaveBeenCalled();
    expect(states.has('doc_1')).toBe(false);
  });
});

const ann = (patch: Partial<Annotation> = {}): Annotation => ({ ...annotation, ...patch });

const conflictState = (
  id: string,
  remoteSnapshot: unknown = ann({ note: 'remote' }),
): SyncResourceState => ({
  id,
  kind: 'annotation',
  remoteEtag: 'e-local',
  remotePath: annotationPath(id),
  localUpdatedAt: 1,
  dirty: true,
  conflict: {
    remoteEtag: 'e-remote',
    remoteUpdatedAt: 2,
    detectedAt: 3,
    ...(remoteSnapshot === undefined ? {} : { remoteSnapshot }),
  },
});

const harness = (
  opts: {
    readonly local?: Annotation | null;
    readonly remote?: Annotation;
    readonly remoteSnapshot?: unknown;
    readonly snapshotRestore?: boolean;
  } = {},
) => {
  const states = new Map<string, SyncResourceState>();
  states.set(
    annotation.id,
    conflictState(annotation.id, opts.remoteSnapshot ?? opts.remote ?? ann({ note: 'remote' })),
  );
  const repo: SyncMetadataRepository = {
    getAll: async () => [...states.values()],
    get: async (id) => states.get(id),
    upsert: async (state) => {
      states.set(state.id, state);
    },
    remove: async (id) => {
      states.delete(id);
    },
    markDirty: async () => undefined,
    recordConflict: async (state) => {
      states.set(state.id, state);
    },
    listDirty: async () => [...states.values()].filter((state) => state.dirty),
    listConflicts: async () => [...states.values()].filter((state) => state.conflict !== undefined),
  };
  const local = opts.local === undefined ? annotation : opts.local;
  const service: ConflictAnnotationsService & {
    get: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    restore: ReturnType<typeof vi.fn>;
    restoreSnapshot?: ReturnType<typeof vi.fn>;
  } = {
    get: vi.fn(async () => local),
    update: vi.fn(async (_id, patch) => ann(patch as Partial<Annotation>)),
    restore: vi.fn(async () => ann()),
    ...(opts.snapshotRestore === false
      ? {}
      : { restoreSnapshot: vi.fn(async (snapshot: Annotation) => snapshot) }),
  };
  const engine = { runOnce: vi.fn(async () => undefined) };
  const resolver = new ConflictResolver({
    syncMetadata: repo,
    annotationsService: service,
    engine,
    clock: { now: () => 42 },
  });
  return { resolver, states, service, engine };
};
