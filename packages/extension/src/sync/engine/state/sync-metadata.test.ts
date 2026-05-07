import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

import { closeDb, openDb } from '@/storage/db.js';
import { DB_NAME, DB_VERSION, STORES } from '@/storage/schema.js';

import { annotationPath } from '../paths.js';
import { IndexedDbSyncMetadataRepository, type SyncResourceState } from './sync-metadata.js';

const originalIndexedDb = globalThis.indexedDB;

const state = (patch: Partial<SyncResourceState> = {}): SyncResourceState => ({
  id: 'ann_1',
  kind: 'annotation',
  remoteEtag: 'e1',
  remotePath: annotationPath('ann_1'),
  localUpdatedAt: 1,
  lastPushedAt: 2,
  lastPulledAt: 3,
  dirty: false,
  ...patch,
});

describe('sync metadata repository', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', { value: new IDBFactory(), configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: originalIndexedDb,
      configurable: true,
    });
  });

  it('upserts and gets a state row', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(state());
    expect(await repo.get('ann_1')).toEqual(state());
    closeDb(db);
  });

  it('returns all state rows', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(state({ id: 'ann_1', remotePath: annotationPath('ann_1') }));
    await repo.upsert(state({ id: 'ann_2', remotePath: annotationPath('ann_2') }));
    expect(await repo.getAll()).toHaveLength(2);
    closeDb(db);
  });

  it('markDirty creates new state with default path', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.markDirty('ann_1', 'annotation', 10);
    expect(await repo.get('ann_1')).toMatchObject({
      dirty: true,
      localUpdatedAt: 10,
      remotePath: annotationPath('ann_1'),
    });
    closeDb(db);
  });

  it('markDirty toggles bit and bumps localUpdatedAt', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(state({ localUpdatedAt: 5, dirty: false }));
    await repo.markDirty('ann_1', 'annotation', 12);
    expect(await repo.get('ann_1')).toMatchObject({ dirty: true, localUpdatedAt: 12 });
    closeDb(db);
  });

  it('markDirty preserves larger localUpdatedAt', async () => {
    /** @requirement FR-061 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(state({ localUpdatedAt: 20 }));
    await repo.markDirty('ann_1', 'annotation', 12);
    expect(await repo.get('ann_1')).toMatchObject({ localUpdatedAt: 20 });
    closeDb(db);
  });

  it('listDirty filters dirty rows', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(state({ id: 'ann_1', dirty: true, remotePath: annotationPath('ann_1') }));
    await repo.upsert(state({ id: 'ann_2', dirty: false, remotePath: annotationPath('ann_2') }));
    expect((await repo.listDirty()).map((row) => row.id)).toEqual(['ann_1']);
    closeDb(db);
  });

  it('listConflicts filters conflict rows', async () => {
    /** @requirement FR-054 FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(
      state({
        id: 'ann_1',
        remotePath: annotationPath('ann_1'),
        conflict: { remoteEtag: 'e2', remoteUpdatedAt: 5, detectedAt: 6 },
      }),
    );
    await repo.upsert(state({ id: 'ann_2', remotePath: annotationPath('ann_2') }));
    expect((await repo.listConflicts()).map((row) => row.id)).toEqual(['ann_1']);
    closeDb(db);
  });

  it('remove deletes state rows', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    const repo = new IndexedDbSyncMetadataRepository(db);
    await repo.upsert(state());
    await repo.remove('ann_1');
    expect(await repo.get('ann_1')).toBeUndefined();
    closeDb(db);
  });

  it('migration keeps sync metadata store available after version 3 upgrade', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    expect(DB_VERSION).toBe(3);
    expect(db.objectStoreNames.contains(STORES.syncMetadata)).toBe(true);
    closeDb(db);
  });

  it('migration is idempotent across reopen', async () => {
    /** @requirement FR-061 */
    const db = await openDb();
    closeDb(db);
    const reopened = await openDb();
    expect(reopened.version).toBe(3);
    expect(reopened.objectStoreNames.contains(STORES.syncMetadata)).toBe(true);
    closeDb(reopened);
  });

  it('adds only sync metadata store to existing schema shape', async () => {
    /** @requirement FR-055 */
    const db = await openDb();
    expect(Array.from(db.objectStoreNames).sort()).toEqual([
      'annotations',
      'documents',
      'meta',
      'recoverySnapshots',
      'syncMetadata',
      'tags',
    ]);
    expect(db.name).toBe(DB_NAME);
    closeDb(db);
  });
});
