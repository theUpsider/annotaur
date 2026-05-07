import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { documentId, iso8601, type DocumentRef } from '@shared/index.js';

import { AnnotationsService, type AnnotationEventEmitter } from '@/core/annotations/index.js';
import {
  AnnotationsRepository,
  closeDb,
  DocumentsRepository,
  openDb,
  STORES,
  TagsRepository,
} from '@/storage/index.js';
import { resetDatabase, makeAnnotation } from '../../../tests/unit/storage/helpers.js';
import { RecoveryStore } from './recovery-store.js';
import { RecoveryService } from './recovery-service.js';

describe('recovery integration', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('captures, caps, evicts, and restores real IndexedDB snapshots through the annotation service', async () => {
    /** @requirement FR-176 FR-177 NFR-078 */
    const db = await openDb();
    const annotationsRepo = new AnnotationsRepository(db);
    const documentsRepo = new DocumentsRepository(db);
    const tagsRepo = new TagsRepository(db);
    const events: AnnotationEventEmitter = {
      emit: () => undefined,
      subscribe: () => () => undefined,
    };
    const service = new AnnotationsService({
      annotations: annotationsRepo,
      documents: documentsRepo,
      tags: tagsRepo,
      events,
    });
    const recovery = new RecoveryService({
      annotationsRepo,
      documentsRepo,
      tagsRepo,
      annotationsService: service,
      store: new RecoveryStore(db),
    });
    await documentsRepo.put(doc('doc_1'));
    await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        annotationsRepo.put(makeAnnotation(index, { documentId: documentId('doc_1') })),
      ),
    );
    const first = await recovery.snapshotNow('manual');
    expect(await recovery.count()).toBe(1);
    await annotationsRepo.hardDelete(makeAnnotation(0).id);
    await annotationsRepo.hardDelete(makeAnnotation(1).id);
    await recovery.snapshotNow('manual');
    expect(await recovery.count()).toBe(2);
    for (let index = 0; index < 5; index += 1) await recovery.snapshotNow('pre-push');
    expect(await recovery.count()).toBe(5);
    expect((await recovery.list()).some((snapshot) => snapshot.id === first.id)).toBe(false);
    const target = (await recovery.list())[3]!;
    expect(target.annotations.length).toBeGreaterThan(0);
    await recovery.restore(target.id, 'merge');
    expect((await annotationsRepo.listAll({ includeDeleted: true })).length).toBeGreaterThanOrEqual(
      target.annotations.length,
    );
    await recovery.restore(target.id, 'replace');
    expect(await annotationsRepo.listAll({ includeDeleted: true })).toEqual(target.annotations);
    expect(db.objectStoreNames.contains(STORES.recoverySnapshots)).toBe(true);
    closeDb(db);
  });
});

const doc = (id: string): DocumentRef => ({
  id: documentId(id),
  url: `https://${id}.example`,
  canonicalUrl: `https://${id}.example`,
  title: id,
  createdAt: iso8601('2026-05-06T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-06T00:00:00.000Z'),
});
