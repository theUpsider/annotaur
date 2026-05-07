import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { annotationId, iso8601, type AnchorBundle, type Annotation } from '@shared/index.js';
import type { IDBPDatabase } from 'idb';

import { InMemoryAnnotationEventEmitter, AnnotationsService } from '@/core/annotations/index.js';
import {
  AnnotationsRepository,
  closeDb,
  DocumentsRepository,
  openDb,
  TagsRepository,
  type AnnotaurDbSchema,
} from '@/storage/index.js';
import { DB_NAME } from '@/storage/schema.js';

import { HistoryEngine } from './engine.js';

const anchors: AnchorBundle = [{ kind: 'text-quote', exact: 'text', prefix: '', suffix: '' }];

describe('history integration', () => {
  let db: IDBPDatabase<AnnotaurDbSchema>;
  let annotations: AnnotationsRepository;
  let documents: DocumentsRepository;
  let events: InMemoryAnnotationEventEmitter;
  let service: AnnotationsService;
  let engine: HistoryEngine;

  beforeEach(async () => {
    await resetDatabase();
    db = await openDb();
    annotations = new AnnotationsRepository(db);
    documents = new DocumentsRepository(db);
    events = new InMemoryAnnotationEventEmitter();
    service = new AnnotationsService({
      annotations,
      documents,
      tags: new TagsRepository(db),
      events,
    });
    engine = new HistoryEngine(events, { annotationsService: service }, events, {
      depth: 5,
      documentForAnnotation: async (annotation) => documents.get(annotation.documentId),
    });
    engine.start();
  });

  afterEach(async () => {
    engine.stop();
    closeDb(db);
    await resetDatabase();
  });

  it('records, undoes, redoes, clears redo, groups bulk import, skips sync, detects conflicts, and caps capacity', async () => {
    /** @requirement FR-123 FR-124 FR-128 FR-129 FR-125 NFR-039 */
    const created: Annotation[] = [];
    for (let index = 0; index < 5; index += 1) {
      created.push(await service.create(input(index)));
      await flushRecorded();
    }
    while (engine.getStateSnapshot().depth < 5) await flushRecorded();
    expect(engine.getStateSnapshot()).toMatchObject({ canUndo: true, canRedo: false, depth: 5 });

    await engine.undo();
    await engine.undo();
    await engine.undo();
    expect((await service.listAll()).filter((item) => item.deletedAt === null)).toHaveLength(2);
    expect(engine.getStateSnapshot()).toMatchObject({ canRedo: true, redoDepth: 3 });

    await engine.redo();
    expect((await service.listAll()).filter((item) => item.deletedAt === null)).toHaveLength(3);
    expect(engine.getStateSnapshot()).toMatchObject({ redoDepth: 2 });

    await service.create(input(99));
    await flushRecorded();
    expect(engine.getStateSnapshot().canRedo).toBe(false);

    const imported = Array.from({ length: 10 }, (_, index) => importedAnnotation(index));
    await service.bulkImport(imported);
    await flushRecorded();
    expect(engine.getStateSnapshot().depth).toBe(5);
    await engine.undo();
    const importedAfterUndo = await Promise.all(imported.map((item) => service.get(item.id)));
    expect(importedAfterUndo.every((item) => item?.deletedAt !== null)).toBe(true);

    const target = created[0]!;
    await service.update(target.id, { note: 'sync edit' }, { origin: 'sync' });
    await flushRecorded();
    expect(engine.getStateSnapshot().depth).toBe(4);

    const editable = (await service.listAll()).find((item) => item.deletedAt === null)!;
    const edited = await service.update(editable.id, { note: 'mine' });
    await flushRecorded();
    await service.update(edited.id, { note: 'foreign' }, { origin: 'sync' });
    const beforeDepth = engine.getStateSnapshot().depth;
    await expect(engine.undo()).resolves.toMatchObject({
      outcome: { ok: false, reason: 'foreign-modification' },
    });
    expect(engine.getStateSnapshot().depth).toBe(beforeDepth);

    for (let index = 0; index < 7; index += 1) {
      await service.create(input(200 + index));
      await flushRecorded();
    }
    let undoCount = 0;
    for (let index = 0; index < 7; index += 1) {
      const result = await engine.undo();
      if (result.outcome.ok) undoCount += 1;
    }
    expect(undoCount).toBe(5);
    expect(engine.getStateSnapshot().depth).toBe(0);
  });
});

const input = (index: number) => ({
  url: 'https://example.com/page',
  title: 'Example',
  selectedText: `text ${index}`,
  anchors,
});

const importedAnnotation = (index: number): Annotation => ({
  id: annotationId(`ann_import_${index}`),
  documentId: 'doc_import' as Annotation['documentId'],
  kind: 'highlight',
  color: 'yellow',
  selectedText: `import ${index}`,
  note: '',
  tags: [],
  favorite: false,
  anchors,
  createdAt: iso8601('2026-05-07T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-07T00:00:00.000Z'),
  revision: 1,
  deletedAt: null,
});

const flushRecorded = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const resetDatabase = async (): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('deleteDatabase failed'));
    request.onblocked = () => reject(new Error('deleteDatabase blocked'));
  });
};
