import { iso8601 } from '@shared/index.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AnnotationsRepository, closeDb, openDb, STORES } from '@/storage/index.js';

import { docOne, docTwo, makeAnnotation, resetDatabase, tagOne, tagTwo } from './helpers.js';

describe('AnnotationsRepository', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('puts and gets an annotation', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const annotation = makeAnnotation(1);

    await repo.put(annotation);

    await expect(repo.get(annotation.id)).resolves.toEqual(annotation);
    closeDb(db);
  });

  it('round-trips favorited annotations through put and get', async () => {
    /** @requirement FR-062 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const annotation = makeAnnotation(1, { favorite: true });

    await repo.put(annotation);

    await expect(repo.get(annotation.id)).resolves.toMatchObject({ favorite: true });
    closeDb(db);
  });

  it('preserves favorite values through bulkPut and list', async () => {
    /** @requirement FR-062 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([makeAnnotation(1, { favorite: true }), makeAnnotation(2)]);

    const listed = await repo.list(docOne);

    expect(new Map(listed.map((annotation) => [annotation.id, annotation.favorite]))).toEqual(
      new Map([
        [makeAnnotation(1).id, true],
        [makeAnnotation(2).id, false],
      ]),
    );
    closeDb(db);
  });

  it('defaults legacy rows without favorite to false', async () => {
    /** @requirement FR-062 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const { favorite: _favorite, ...legacy } = makeAnnotation(1, { favorite: true });
    await db.put(STORES.annotations, { ...legacy, isActive: 1 });

    await expect(repo.get(legacy.id)).resolves.toMatchObject({ favorite: false });
    closeDb(db);
  });

  it('defaults legacy rows to false in listAll while keeping active filtering', async () => {
    /** @requirement FR-062 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const { favorite: _favorite, ...legacy } = makeAnnotation(1, { favorite: true });
    await db.put(STORES.annotations, { ...legacy, isActive: 1 });

    const all = await repo.listAll();

    expect(all).toHaveLength(1);
    expect(all[0]?.favorite).toBe(false);
    closeDb(db);
  });

  it('returns null for a missing annotation', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);

    await expect(repo.get(makeAnnotation(1).id)).resolves.toBeNull();
    closeDb(db);
  });

  it('lists annotations for one document', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([makeAnnotation(1), makeAnnotation(2, { documentId: docTwo })]);

    await expect(repo.list(docOne)).resolves.toHaveLength(1);
    closeDb(db);
  });

  it('filters deleted annotations by default', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([
      makeAnnotation(1),
      makeAnnotation(2, { deletedAt: iso8601('2026-05-06T01:00:00.000Z') }),
    ]);

    await expect(repo.list(docOne)).resolves.toHaveLength(1);
    closeDb(db);
  });

  it('includes deleted annotations when requested', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([
      makeAnnotation(1),
      makeAnnotation(2, { deletedAt: iso8601('2026-05-06T01:00:00.000Z') }),
    ]);

    await expect(repo.list(docOne, { includeDeleted: true })).resolves.toHaveLength(2);
    closeDb(db);
  });

  it('soft deletes with deletedAt, inactive index field, and incremented revision', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const annotation = makeAnnotation(1, { revision: 3 });
    await repo.put(annotation);

    const deleted = await repo.delete(annotation.id);
    const stored = await db.get(STORES.annotations, annotation.id);

    expect(deleted.deletedAt).not.toBeNull();
    expect(deleted.revision).toBe(4);
    expect(stored?.isActive).toBe(0);
    closeDb(db);
  });

  it('hard deletes an annotation row', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const annotation = makeAnnotation(1);
    await repo.put(annotation);

    await repo.hardDelete(annotation.id);

    await expect(repo.get(annotation.id)).resolves.toBeNull();
    closeDb(db);
  });

  it('finds text in selectedText', async () => {
    /** @requirement FR-059 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([makeAnnotation(1, { selectedText: 'needle is here' }), makeAnnotation(2)]);

    await expect(repo.searchByText('needle')).resolves.toHaveLength(1);
    closeDb(db);
  });

  it('finds text in note', async () => {
    /** @requirement FR-059 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([makeAnnotation(1, { note: 'hidden needle note' }), makeAnnotation(2)]);

    await expect(repo.searchByText('needle')).resolves.toHaveLength(1);
    closeDb(db);
  });

  it('filters search by tag, color, kind, document, and limit', async () => {
    /** @requirement FR-059 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.bulkPut([
      makeAnnotation(1, { selectedText: 'needle', tags: [tagOne], color: 'green', kind: 'note' }),
      makeAnnotation(2, { selectedText: 'needle', tags: [tagTwo], color: 'green', kind: 'note' }),
      makeAnnotation(3, { selectedText: 'needle', tags: [tagOne], color: 'red', kind: 'note' }),
      makeAnnotation(4, {
        selectedText: 'needle',
        tags: [tagOne],
        color: 'green',
        kind: 'highlight',
      }),
      makeAnnotation(5, {
        selectedText: 'needle',
        tags: [tagOne],
        color: 'green',
        kind: 'note',
        documentId: docTwo,
      }),
    ]);

    const results = await repo.searchByText('needle', {
      documentId: docOne,
      tagIds: [tagOne],
      color: 'green',
      kind: 'note',
      limit: 1,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.id).toBe(makeAnnotation(1).id);
    closeDb(db);
  });

  it('returns no search results for blank queries', async () => {
    /** @requirement FR-059 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    await repo.put(makeAnnotation(1));

    await expect(repo.searchByText('   ')).resolves.toEqual([]);
    closeDb(db);
  });

  it('bulkPut rolls back all records when one write fails', async () => {
    /** @requirement EIR-014 */
    const db = await openDb();
    const repo = new AnnotationsRepository(db);
    const good = makeAnnotation(1);
    const invalid = makeAnnotation(2);
    Object.defineProperty(invalid, 'selectedText', {
      value: () => 'not cloneable',
      enumerable: true,
    });

    await expect(repo.bulkPut([good, invalid])).rejects.toMatchObject({
      code: 'storage/annotations.bulkPut',
    });
    await expect(repo.get(good.id)).resolves.toBeNull();
    closeDb(db);
  });
});
