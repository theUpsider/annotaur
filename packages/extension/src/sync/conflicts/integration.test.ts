import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

import { iso8601, type Annotation, type AnnotationId } from '@shared/index.js';
import { annotation, tag } from '../../../tests/fixtures/messages.js';
import { AnnotationsService, type AnnotationEventEmitter } from '@/core/annotations/index.js';
import {
  closeDb,
  openDb,
  AnnotationsRepository,
  DocumentsRepository,
  TagsRepository,
} from '@/storage/index.js';
import { annotationPath } from '@/sync/engine/paths.js';
import { IndexedDbSyncMetadataRepository } from '@/sync/engine/state/sync-metadata.js';
import { HistoryRecorder } from '@/history/recorder.js';

import { ConflictResolver } from './resolver.js';

const originalIndexedDb = globalThis.indexedDB;

describe('conflict resolver integration', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', { value: new IDBFactory(), configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: originalIndexedDb,
      configurable: true,
    });
  });

  it('joins, resolves, merges, and preserves idempotent semantics with real storage services', async () => {
    /** @requirement FR-102 FR-103 FR-104 FR-105 FR-106 FR-107 FR-108 A11Y-021 */
    const db = await openDb();
    const annotations = new AnnotationsRepository(db);
    const documents = new DocumentsRepository(db);
    const tags = new TagsRepository(db);
    const events = new LocalAnnotationEventEmitter();
    const service = new AnnotationsService({
      annotations,
      documents,
      tags,
      events,
      now: () => iso8601('2026-05-06T01:00:00.000Z'),
    });
    const metadata = new IndexedDbSyncMetadataRepository(db);
    const pushes: string[] = [];
    const resolver = new ConflictResolver({
      syncMetadata: metadata,
      annotationsService: service,
      engine: { runOnce: async (reason) => pushes.push(reason) },
    });
    const recorded: unknown[] = [];
    const recorder = new HistoryRecorder(events, { push: (command) => recorded.push(command) });
    recorder.seed([local('ann_1'), local('ann_2'), local('ann_3')]);
    recorder.start();
    const resolvedEvents: string[] = [];
    resolver.addEventListener('conflict.resolved', (event) =>
      resolvedEvents.push(`${event.id}:${event.resolution}`),
    );

    await tags.upsert(tag);
    await annotations.put(local('ann_1'));
    await annotations.put(local('ann_2'));
    await annotations.put(local('ann_3'));
    await metadata.recordConflict(conflict('ann_1', remote('ann_1', 'remote one')));
    await metadata.recordConflict(conflict('ann_2', remote('ann_2', 'remote two')));
    await metadata.recordConflict(conflict('ann_3', remote('ann_3', 'remote three')));

    const initial = await resolver.listConflictViews();
    expect(initial).toHaveLength(3);
    expect(initial[0]?.localSnapshot).toMatchObject({ note: 'local ann_1' });
    expect(initial[0]?.remoteSnapshot).toMatchObject({ note: 'remote one' });

    const keepLocal = await resolver.resolveKeepLocal('ann_1');
    expect(keepLocal).toMatchObject({ ok: true });
    expect((await service.get('ann_1' as AnnotationId))?.note).toBe('local ann_1');
    expect(pushes).toEqual(['conflict-keep-local']);
    expect(resolvedEvents).toEqual(['ann_1:keep-local']);
    expect(await resolver.listConflictViews()).toHaveLength(2);

    const keepRemote = await resolver.resolveKeepRemote('ann_2');
    if (!keepRemote.ok) throw new Error(`${keepRemote.reason}:${keepRemote.details ?? ''}`);
    expect(keepRemote).toMatchObject({ ok: true });
    expect((await service.get('ann_2' as AnnotationId))?.note).toBe('remote two');
    expect(pushes).toEqual(['conflict-keep-local']);
    expect(await resolver.listConflictViews()).toHaveLength(1);

    const merge = await resolver.resolveMerge('ann_3', { note: 'merged three', color: 'green' });
    expect(merge).toMatchObject({ ok: true });
    const merged = await service.get('ann_3' as AnnotationId);
    expect(merged?.note).toBe('merged three');
    expect(merged?.color).toBe('green');
    expect(pushes).toEqual(['conflict-keep-local', 'conflict-merge']);
    expect(recorded).toHaveLength(1);
    expect(await resolver.listConflictViews()).toHaveLength(0);

    const again = await resolver.resolveKeepLocal('ann_1');
    expect(again).toEqual(keepLocal);
    expect(resolvedEvents).toHaveLength(3);
    await expect(resolver.resolveBatch(['ann_1'], 'merge')).resolves.toEqual({
      resolved: [],
      failed: [{ id: 'ann_1', reason: 'merge-not-batchable' }],
    });
    closeDb(db);
  });
});

const local = (id: string): Annotation => ({
  ...annotation,
  id: id as AnnotationId,
  note: `local ${id}`,
  updatedAt: '2026-05-06T00:10:00.000Z' as Annotation['updatedAt'],
});

const remote = (id: string, note: string): Annotation => ({
  ...annotation,
  id: id as AnnotationId,
  note,
  updatedAt: '2026-05-06T00:20:00.000Z' as Annotation['updatedAt'],
});

const conflict = (id: string, remoteSnapshot: Annotation) => ({
  id,
  kind: 'annotation' as const,
  remoteEtag: 'e-local',
  remotePath: annotationPath(id),
  localUpdatedAt: 1,
  dirty: true,
  conflict: { remoteEtag: 'e-remote', remoteUpdatedAt: 2, detectedAt: 3, remoteSnapshot },
});

class LocalAnnotationEventEmitter implements AnnotationEventEmitter {
  readonly listeners = new Set<(event: Parameters<AnnotationEventEmitter['emit']>[0]) => void>();
  emit(event: Parameters<AnnotationEventEmitter['emit']>[0]): void {
    this.listeners.forEach((listener) => listener(event));
  }
  subscribe(listener: (event: Parameters<AnnotationEventEmitter['emit']>[0]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
