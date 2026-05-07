// @requirement FR-001 FR-002 FR-004 FR-007 FR-009 FR-020 FR-043 FR-059 FR-063 FR-065 FR-066 FR-133 FR-159 FR-160 FR-163 EIR-014

import {
  annotationId,
  iso8601,
  tagId,
  type AnchorBundle,
  type Annotation,
  type AnnotationId,
} from '@shared/index.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { InMemoryAnnotationEventEmitter } from './events.js';
import { AnnotationsService, type CreateAnnotationFromUiInput } from './service.js';
import {
  AnnotationsRepository,
  closeDb,
  DocumentsRepository,
  openDb,
  STORES,
  TagsRepository,
  type AnnotaurDbSchema,
} from '@/storage/index.js';
import type { IDBPDatabase } from 'idb';
import { DB_NAME } from '@/storage/schema.js';

const anchors: AnchorBundle = [
  { kind: 'text-quote', exact: 'annotated text', prefix: 'before ', suffix: ' after' },
];

const fixedTimes = [
  iso8601('2026-05-06T10:00:00.000Z'),
  iso8601('2026-05-06T10:01:00.000Z'),
  iso8601('2026-05-06T10:02:00.000Z'),
  iso8601('2026-05-06T10:03:00.000Z'),
];

describe('AnnotationsService', () => {
  let db: IDBPDatabase<AnnotaurDbSchema>;
  let annotations: AnnotationsRepository;
  let documents: DocumentsRepository;
  let tags: TagsRepository;
  let events: InMemoryAnnotationEventEmitter;
  let service: AnnotationsService;
  let nextId: number;
  let nextTime: number;

  beforeEach(async () => {
    await resetDatabase();
    db = await openDb();
    annotations = new AnnotationsRepository(db);
    documents = new DocumentsRepository(db);
    tags = new TagsRepository(db);
    events = new InMemoryAnnotationEventEmitter();
    nextId = 1;
    nextTime = 0;
    service = new AnnotationsService({
      annotations,
      documents,
      tags,
      events,
      newId: () => annotationId(`ann_service_${nextId++}`),
      now: () => fixedTimes[nextTime++] ?? fixedTimes.at(-1) ?? iso8601('2026-05-06T10:00:00.000Z'),
    });
  });

  afterEach(async () => {
    closeDb(db);
    await resetDatabase();
  });

  it('upserts a new DocumentRef on first create', async () => {
    const annotation = await service.create(input({ url: 'https://example.com/Path/' }));

    const docs = await documents.listAll();
    expect(docs).toHaveLength(1);
    expect(docs[0]?.id).toBe(annotation.documentId);
    expect(docs[0]?.canonicalUrl).toBe('https://example.com/Path');
  });

  it('reuses an existing DocumentRef for the same canonical URL', async () => {
    const first = await service.create(input({ url: 'HTTPS://Example.com/Path/' }));
    const second = await service.create(input({ url: 'https://example.com/Path' }));

    expect(second.documentId).toBe(first.documentId);
    await expect(documents.listAll()).resolves.toHaveLength(1);
  });

  it('rejects empty anchor bundles', async () => {
    await expect(
      service.create(input({ anchors: [] as unknown as AnchorBundle })),
    ).rejects.toMatchObject({ code: 'domain/annotations.invalid-anchors' });
  });

  it('persists created annotations with revision 1', async () => {
    const created = await service.create(input());

    expect(created.revision).toBe(1);
    await expect(annotations.get(created.id)).resolves.toEqual(created);
  });

  it('emits annotation.created after create', async () => {
    const created = await service.create(input());

    expect(events.events).toEqual([
      { type: 'annotation.created', annotation: created, origin: 'user' },
    ]);
  });

  it('update bumps revision and updatedAt', async () => {
    const created = await service.create(input({ note: 'old' }));
    const updated = await service.update(created.id, { note: 'new' });

    expect(updated.revision).toBe(2);
    expect(updated.updatedAt).toBe(fixedTimes[1]);
    expect(updated.note).toBe('new');
  });

  it('emits annotation.updated after update', async () => {
    const created = await service.create(input());
    const updated = await service.update(created.id, { color: 'green' });

    expect(events.events.at(-1)).toEqual({
      type: 'annotation.updated',
      annotation: updated,
      origin: 'user',
    });
  });

  it('softDelete sets deletedAt and inactive storage index field', async () => {
    const created = await service.create(input());
    const deleted = await service.softDelete(created.id);
    const stored = await db.get(STORES.annotations, created.id);

    expect(deleted.deletedAt).not.toBeNull();
    expect(stored?.isActive).toBe(0);
  });

  it('emits annotation.deleted after softDelete', async () => {
    const created = await service.create(input());
    const deleted = await service.softDelete(created.id);

    expect(events.events.at(-1)).toEqual({
      type: 'annotation.deleted',
      id: deleted.id,
      documentId: deleted.documentId,
      annotation: deleted,
      origin: 'user',
    });
  });

  it('restore clears deletedAt and bumps revision', async () => {
    const created = await service.create(input());
    const deleted = await service.softDelete(created.id);
    const restored = await service.restore(created.id);

    expect(restored.deletedAt).toBeNull();
    expect(restored.revision).toBe(deleted.revision + 1);
  });

  it('emits annotation.updated after restore', async () => {
    const created = await service.create(input());
    await service.softDelete(created.id);
    const restored = await service.restore(created.id);

    expect(events.events.at(-1)).toEqual({
      type: 'annotation.updated',
      annotation: restored,
      origin: 'user',
    });
  });

  it('search finds selectedText fragments and filters by tag, color, and kind', async () => {
    const tag = await tags.upsert({ id: tagId('tag_service'), name: 'Important' });
    const matching = await service.create(
      input({ selectedText: 'needle match', tags: [tag.id], color: 'green', kind: 'note' }),
    );
    await service.create(input({ selectedText: 'needle wrong tag', color: 'green', kind: 'note' }));
    await service.create(
      input({ selectedText: 'needle wrong color', tags: [tag.id], color: 'red' }),
    );

    const results = await service.search('needle', {
      tagIds: [tag.id],
      color: 'green',
      kind: 'note',
    });

    expect(results.map((result) => result.id)).toEqual([matching.id]);
  });

  it('setTags updates tag list and bumps revision', async () => {
    const tag = await tags.upsert({ id: tagId('tag_set'), name: 'SetTag' });
    const created = await service.create(input());
    const updated = await service.setTags(created.id, [tag.id]);

    expect(updated.tags).toEqual([tag.id]);
    expect(updated.revision).toBe(2);
  });

  it('setFavorite marks an annotation as favorite and bumps revision', async () => {
    /** @requirement FR-062 */
    const created = await service.create(input());
    const updated = await service.setFavorite(created.id, true);

    expect(updated.favorite).toBe(true);
    expect(updated.revision).toBe(2);
    await expect(annotations.get(created.id)).resolves.toMatchObject({ favorite: true });
  });

  it('setFavorite can clear a favorite flag through the update path', async () => {
    /** @requirement FR-062 */
    const created = await service.create(input());
    const favorited = await service.setFavorite(created.id, true);
    const cleared = await service.setFavorite(favorited.id, false);

    expect(cleared.favorite).toBe(false);
    expect(cleared.revision).toBe(3);
  });

  it('setFavorite emits annotation.updated with user origin', async () => {
    /** @requirement FR-062 */
    const created = await service.create(input());
    const updated = await service.setFavorite(created.id, true);

    expect(events.events.at(-1)).toEqual({
      type: 'annotation.updated',
      annotation: updated,
      origin: 'user',
    });
  });

  it('bulkSetFavorite updates every annotation and emits a bulk favorite change', async () => {
    /** @requirement FR-062 */
    const first = await service.create(input({ selectedText: 'favorite first' }));
    const second = await service.create(input({ selectedText: 'favorite second' }));

    const updated = await service.bulkSetFavorite([first.id, second.id], true);

    expect(updated.map((annotation) => annotation.favorite)).toEqual([true, true]);
    expect(events.events.at(-1)).toEqual({
      type: 'annotation.bulkUpdated',
      annotations: updated,
      origin: 'user',
      change: { favorite: true },
    });
  });

  it('bulkImport persists multiple annotations and emits one bulk event', async () => {
    const imported = [
      makeAnnotation(annotationId('ann_import_1')),
      makeAnnotation(annotationId('ann_import_2')),
    ];

    await expect(service.bulkImport(imported)).resolves.toEqual({ imported: 2 });

    await expect(annotations.get(imported[0]!.id)).resolves.toEqual(imported[0]);
    await expect(annotations.get(imported[1]!.id)).resolves.toEqual(imported[1]);
    expect(events.events).toEqual([
      { type: 'annotation.bulkImported', annotations: imported, origin: 'user' },
    ]);
  });

  it('accepts explicit sync origin on mutation events', async () => {
    const created = await service.create(input(), { origin: 'sync' });
    const updated = await service.update(created.id, { note: 'sync' }, { origin: 'sync' });

    expect(events.events[0]).toMatchObject({ type: 'annotation.created', origin: 'sync' });
    expect(events.events[1]).toMatchObject({
      type: 'annotation.updated',
      annotation: updated,
      origin: 'sync',
    });
  });

  it('supports side panel bulk operations and export', async () => {
    /** @requirement FR-013 FR-014 */
    const first = await service.create(input({ selectedText: 'bulk first' }));
    const second = await service.create(input({ selectedText: 'bulk second' }));

    await expect(service.listAll()).resolves.toHaveLength(2);
    await expect(service.bulkSetColor([first.id, second.id], 'purple')).resolves.toHaveLength(2);
    await expect(service.bulkSetTags([first.id, second.id], [])).resolves.toHaveLength(2);
    await expect(service.export([first.id, second.id], 'markdown')).resolves.toContain(
      'bulk first',
    );
    await expect(service.bulkDelete([first.id, second.id])).resolves.toHaveLength(2);
  });

  it('listByUrl canonicalizes before document lookup', async () => {
    const created = await service.create(input({ url: 'HTTPS://Example.com/Path/' }));

    await expect(service.listByUrl('https://example.com/Path')).resolves.toEqual([created]);
  });
});

const input = (
  overrides: Partial<CreateAnnotationFromUiInput> = {},
): CreateAnnotationFromUiInput => ({
  url: 'https://example.com/article',
  title: 'Example Article',
  selectedText: 'annotated text',
  anchors,
  ...overrides,
});

const makeAnnotation = (id: AnnotationId): Annotation => ({
  id,
  documentId: 'doc_import' as Annotation['documentId'],
  kind: 'highlight',
  color: 'yellow',
  selectedText: `imported ${id}`,
  note: '',
  tags: [],
  favorite: false,
  anchors,
  createdAt: iso8601('2026-05-06T11:00:00.000Z'),
  updatedAt: iso8601('2026-05-06T11:00:00.000Z'),
  revision: 1,
  deletedAt: null,
});

const resetDatabase = async (): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('deleteDatabase failed'));
    request.onblocked = () => reject(new Error('deleteDatabase blocked'));
  });
};
