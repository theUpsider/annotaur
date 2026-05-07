import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { documentId, iso8601, tagId, type DocumentRef, type Tag } from '@shared/index.js';

import { closeDb, DB_NAME, openDb, STORES } from '@/storage/index.js';
import { resetDatabase, makeAnnotation } from '../../../tests/unit/storage/helpers.js';
import {
  RecoveryStore,
  computeSnapshotSize,
  isRecoverySnapshot,
  recoveryStoreSortNewestFirst,
} from './recovery-store.js';

describe('recovery snapshot store', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('records and lists snapshots newest first', async () => {
    /** @requirement FR-176 NFR-078 */
    const db = await openDb();
    const store = new RecoveryStore(db, 5, () => 10);
    await store.record(input(1, 'manual'));
    await store.record(input(2, 'pre-push'));
    const rows = await store.list();
    expect(rows.map((row) => row.reason)).toEqual(['pre-push', 'manual']);
    closeDb(db);
  });

  it('gets a recorded snapshot by id', async () => {
    /** @requirement FR-177 */
    const db = await openDb();
    const store = new RecoveryStore(db);
    const snapshot = await store.record(input(1, 'manual'));
    await expect(store.get(snapshot.id)).resolves.toMatchObject({ id: snapshot.id });
    closeDb(db);
  });

  it('returns null for missing snapshots', async () => {
    /** @requirement FR-177 */
    const db = await openDb();
    await expect(new RecoveryStore(db).get('missing')).resolves.toBeNull();
    closeDb(db);
  });

  it('deletes snapshots and reports whether anything changed', async () => {
    /** @requirement FR-177 */
    const db = await openDb();
    const store = new RecoveryStore(db);
    const snapshot = await store.record(input(1, 'manual'));
    await expect(store.delete(snapshot.id)).resolves.toBe(true);
    await expect(store.delete(snapshot.id)).resolves.toBe(false);
    closeDb(db);
  });

  it('clears all snapshots', async () => {
    /** @requirement FR-177 */
    const db = await openDb();
    const store = new RecoveryStore(db);
    await store.record(input(1, 'manual'));
    await store.clear();
    await expect(store.list()).resolves.toHaveLength(0);
    closeDb(db);
  });

  it('caps the ring buffer at five and evicts oldest entries', async () => {
    /** @requirement FR-176 NFR-078 */
    const db = await openDb();
    const store = new RecoveryStore(db, 5);
    const ids: string[] = [];
    for (let index = 0; index < 7; index += 1)
      ids.push((await store.record(input(index, 'manual'))).id);
    const rows = await store.list();
    expect(rows).toHaveLength(5);
    expect(rows.some((row) => row.id === ids[0])).toBe(false);
    expect(rows.some((row) => row.id === ids[1])).toBe(false);
    closeDb(db);
  });

  it('count, has, and latest reflect stored rows', async () => {
    /** @requirement FR-177 */
    const db = await openDb();
    const store = new RecoveryStore(db);
    const first = await store.record(input(1, 'manual'));
    const second = await store.record(input(2, 'manual'));
    expect(await store.count()).toBe(2);
    expect(await store.has(first.id)).toBe(true);
    expect((await store.latest())?.id).toBe(second.id);
    closeDb(db);
  });

  it('exportIndex summarizes rows without full payloads', async () => {
    /** @requirement NFR-078 */
    const db = await openDb();
    const store = new RecoveryStore(db);
    await store.record(input(1, 'manual'));
    expect((await store.exportIndex())[0]).toMatchObject({ annotations: 1, documents: 1, tags: 1 });
    closeDb(db);
  });

  it('helpers compute size, validate shape, and sort newest first', () => {
    /** @requirement NFR-078 */
    const one = { id: 'a', createdAt: 1, reason: 'manual' as const, ...payload(), sizeBytes: 10 };
    const two = { ...one, id: 'b', createdAt: 2 };
    expect(computeSnapshotSize(payload())).toBeGreaterThan(0);
    expect(isRecoverySnapshot(one)).toBe(true);
    expect(recoveryStoreSortNewestFirst([one, two]).map((row) => row.id)).toEqual(['b', 'a']);
  });

  it('upgrades a v2 database while preserving existing annotation data', async () => {
    /** @requirement FR-176 */
    const v2 = await openDB(DB_NAME, 2, {
      upgrade(database) {
        const annotations = database.createObjectStore(STORES.annotations, { keyPath: 'id' });
        annotations.createIndex('by_document', 'documentId');
        annotations.createIndex('by_document_active', ['documentId', 'isActive']);
        annotations.createIndex('by_updatedAt', 'updatedAt');
        annotations.createIndex('by_tag', 'tags', { multiEntry: true });
        annotations.createIndex('by_color', 'color');
        annotations.createIndex('by_kind', 'kind');
        database.createObjectStore(STORES.documents, { keyPath: 'id' });
        database.createObjectStore(STORES.tags, { keyPath: 'id' });
        database.createObjectStore(STORES.meta, { keyPath: 'key' });
        database.createObjectStore(STORES.syncMetadata, { keyPath: 'id' });
      },
    });
    await v2.put(STORES.annotations, { ...makeAnnotation(1), isActive: 1 });
    v2.close();
    const v3 = await openDb();
    expect(v3.objectStoreNames.contains(STORES.recoverySnapshots)).toBe(true);
    expect(await v3.count(STORES.annotations)).toBe(1);
    closeDb(v3);
  });
});

const input = (index: number, reason: 'manual' | 'pre-push') => ({
  reason,
  createdAt: index,
  ...payload(index),
});
const payload = (index = 1) => ({
  annotations: [makeAnnotation(index)],
  documents: [doc(index)],
  tags: [tag(index)],
});
const doc = (index: number): DocumentRef => ({
  id: documentId(`doc_${index}`),
  url: `https://${index}.example`,
  canonicalUrl: `https://${index}.example`,
  title: `Document ${index}`,
  createdAt: iso8601('2026-05-06T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-06T00:00:00.000Z'),
});
const tag = (index: number): Tag => ({
  id: tagId(`tag_${index}`),
  name: `tag-${index}`,
  createdAt: iso8601('2026-05-06T00:00:00.000Z'),
});
