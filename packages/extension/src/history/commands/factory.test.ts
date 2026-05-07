// @requirement FR-123 FR-124 FR-129 FR-125 NFR-039

import { describe, expect, it, vi } from 'vitest';
import { annotationId, documentId, iso8601, tagId, type Annotation } from '@shared/index.js';

import {
  createBulkDeleteCommand,
  createBulkImportCommand,
  createBulkUpdateColorCommand,
  createBulkUpdateTagsCommand,
  createCreateAnnotationCommand,
  createDeleteAnnotationCommand,
  createUpdateAnnotationCommand,
} from './factory.js';
import type { CommandContext } from './types.js';

describe('history command factory', () => {
  it('createAnnotation apply restores missing annotation with same id', async () => {
    const { ctx, service } = harness(null);
    const command = createCreateAnnotationCommand({ created: ann(), input: input() });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: true, affectedIds: ['ann_1'] });
    expect(service.restoreSnapshot).toHaveBeenCalledWith(ann(), { origin: 'redo' });
  });

  it('createAnnotation revert deletes unchanged live annotation', async () => {
    const snapshot = ann();
    const { ctx, service } = harness(snapshot);
    const command = createCreateAnnotationCommand({ created: snapshot, input: input() });
    await expect(command.revert(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.softDelete).toHaveBeenCalledWith(snapshot.id, { origin: 'undo' });
  });

  it('createAnnotation revert returns foreign-modification on drift', async () => {
    const { ctx } = harness({ ...ann(), revision: 2 });
    const command = createCreateAnnotationCommand({ created: ann(), input: input() });
    await expect(command.revert(ctx)).resolves.toMatchObject({
      ok: false,
      reason: 'foreign-modification',
    });
  });

  it('updateAnnotation apply replays after-state patch', async () => {
    const before = ann({ note: 'before' });
    const after = ann({
      note: 'after',
      revision: 2,
      updatedAt: iso8601('2026-05-07T00:01:00.000Z'),
    });
    const { ctx, service } = harness(before);
    const command = createUpdateAnnotationCommand({ before, after, patch: { note: 'after' } });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.update).toHaveBeenCalledWith(before.id, { note: 'after' }, { origin: 'redo' });
  });

  it('updateAnnotation revert restores before-state patch', async () => {
    const before = ann({ note: 'before' });
    const after = ann({
      note: 'after',
      revision: 2,
      updatedAt: iso8601('2026-05-07T00:01:00.000Z'),
    });
    const { ctx, service } = harness(after);
    const command = createUpdateAnnotationCommand({ before, after, patch: { note: 'after' } });
    await expect(command.revert(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.update).toHaveBeenCalledWith(before.id, { note: 'before' }, { origin: 'undo' });
  });

  it('updateAnnotation returns not-found when live annotation vanished', async () => {
    const { ctx } = harness(null);
    const command = createUpdateAnnotationCommand({
      before: ann(),
      after: ann({ note: 'after' }),
      patch: { note: 'after' },
    });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('updateAnnotation returns foreign-modification on drift', async () => {
    const command = createUpdateAnnotationCommand({
      before: ann(),
      after: ann({ note: 'after' }),
      patch: { note: 'after' },
    });
    const { ctx } = harness(ann({ revision: 9 }));
    await expect(command.apply(ctx)).resolves.toMatchObject({
      ok: false,
      reason: 'foreign-modification',
    });
  });

  it('deleteAnnotation apply deletes restored snapshot', async () => {
    const deleted = ann({ deletedAt: iso8601('2026-05-07T00:02:00.000Z') });
    const { ctx, service } = harness({ ...deleted, deletedAt: null });
    const command = createDeleteAnnotationCommand({ deleted });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.softDelete).toHaveBeenCalledWith(deleted.id, { origin: 'redo' });
  });

  it('deleteAnnotation revert restores same id and anchor', async () => {
    const deleted = ann({ deletedAt: iso8601('2026-05-07T00:02:00.000Z') });
    const { ctx, service } = harness(deleted);
    const command = createDeleteAnnotationCommand({ deleted });
    await expect(command.revert(ctx)).resolves.toMatchObject({
      ok: true,
      affectedIds: [deleted.id],
    });
    expect(service.restoreSnapshot).toHaveBeenCalledWith(
      { ...deleted, deletedAt: null },
      { origin: 'undo' },
    );
  });

  it('deleteAnnotation revert returns foreign-modification on changed tombstone', async () => {
    const deleted = ann({ deletedAt: iso8601('2026-05-07T00:02:00.000Z') });
    const { ctx } = harness({ ...deleted, revision: 7 });
    const command = createDeleteAnnotationCommand({ deleted });
    await expect(command.revert(ctx)).resolves.toMatchObject({
      ok: false,
      reason: 'foreign-modification',
    });
  });

  it('bulkUpdateColor apply updates every id', async () => {
    const before = [ann({ id: annotationId('ann_1') }), ann({ id: annotationId('ann_2') })];
    const after = before.map((item) => ({
      ...item,
      color: 'purple' as const,
      revision: item.revision + 1,
    }));
    const { ctx, service } = harnessMany(before);
    const command = createBulkUpdateColorCommand({ before, after, color: 'purple' });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.update).toHaveBeenCalledTimes(2);
  });

  it('bulkUpdateColor revert restores previous colors', async () => {
    const before = [
      ann({ id: annotationId('ann_1'), color: 'yellow' }),
      ann({ id: annotationId('ann_2'), color: 'green' }),
    ];
    const after = before.map((item) => ({ ...item, color: 'blue' as const, revision: 2 }));
    const { ctx, service } = harnessMany(after);
    const command = createBulkUpdateColorCommand({ before, after, color: 'blue' });
    await expect(command.revert(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.update).toHaveBeenCalledWith(
      before[0]!.id,
      { color: 'yellow' },
      { origin: 'undo' },
    );
  });

  it('bulkUpdateColor returns foreign-modification on drift', async () => {
    const before = [ann()];
    const after = [{ ...ann(), color: 'blue' as const, revision: 2 }];
    const { ctx } = harnessMany([{ ...before[0]!, revision: 8 }]);
    const command = createBulkUpdateColorCommand({ before, after, color: 'blue' });
    await expect(command.apply(ctx)).resolves.toMatchObject({
      ok: false,
      reason: 'foreign-modification',
    });
  });

  it('bulkUpdateTags apply updates every id', async () => {
    const before = [ann({ id: annotationId('ann_1') }), ann({ id: annotationId('ann_2') })];
    const after = before.map((item) => ({ ...item, tags: [tagId('tag_x')], revision: 2 }));
    const { ctx, service } = harnessMany(before);
    const command = createBulkUpdateTagsCommand({ before, after, tagIds: [tagId('tag_x')] });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.update).toHaveBeenCalledWith(
      before[0]!.id,
      { tags: [tagId('tag_x')] },
      { origin: 'redo' },
    );
  });

  it('bulkUpdateTags returns foreign-modification on drift', async () => {
    const before = [ann()];
    const after = [{ ...ann(), tags: [tagId('tag_x')], revision: 2 }];
    const { ctx } = harnessMany([{ ...before[0]!, revision: 4 }]);
    const command = createBulkUpdateTagsCommand({ before, after, tagIds: [tagId('tag_x')] });
    await expect(command.apply(ctx)).resolves.toMatchObject({
      ok: false,
      reason: 'foreign-modification',
    });
  });

  it('bulkDelete apply deletes all restored ids', async () => {
    const deleted = [ann({ id: annotationId('ann_1') }), ann({ id: annotationId('ann_2') })];
    const { ctx, service } = harnessMany(deleted);
    const command = createBulkDeleteCommand({
      deleted: deleted.map((item) => ({ ...item, deletedAt: iso8601('2026-05-07T00:02:00.000Z') })),
    });
    await expect(command.apply(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.softDelete).toHaveBeenCalledTimes(2);
  });

  it('bulkDelete revert restores every snapshot in one command', async () => {
    const deleted = [
      ann({ id: annotationId('ann_1'), deletedAt: iso8601('2026-05-07T00:02:00.000Z') }),
    ];
    const { ctx, service } = harnessMany(deleted);
    const command = createBulkDeleteCommand({ deleted });
    await expect(command.revert(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.restoreSnapshot).toHaveBeenCalledWith(
      { ...deleted[0]!, deletedAt: null },
      { origin: 'undo' },
    );
  });

  it('bulkDelete returns foreign-modification on drift', async () => {
    const deleted = [ann({ deletedAt: iso8601('2026-05-07T00:02:00.000Z') })];
    const { ctx } = harnessMany([{ ...deleted[0]!, revision: 9 }]);
    const command = createBulkDeleteCommand({ deleted });
    await expect(command.revert(ctx)).resolves.toMatchObject({
      ok: false,
      reason: 'foreign-modification',
    });
  });

  it('bulkImport apply imports all annotations', async () => {
    const imported = [ann({ id: annotationId('ann_1') }), ann({ id: annotationId('ann_2') })];
    const { ctx, service } = harnessMany([]);
    const command = createBulkImportCommand({ imported });
    await expect(command.apply(ctx)).resolves.toMatchObject({
      ok: true,
      affectedIds: ['ann_1', 'ann_2'],
    });
    expect(service.bulkImport).toHaveBeenCalledWith(imported, { origin: 'redo' });
  });

  it('bulkImport revert deletes imported ids', async () => {
    const imported = [ann({ id: annotationId('ann_1') }), ann({ id: annotationId('ann_2') })];
    const { ctx, service } = harnessMany(imported);
    const command = createBulkImportCommand({ imported });
    await expect(command.revert(ctx)).resolves.toMatchObject({ ok: true });
    expect(service.softDelete).toHaveBeenCalledTimes(2);
  });
});

const harness = (live: Annotation | null) => harnessMany(live === null ? [] : [live]);

const harnessMany = (live: readonly Annotation[]) => {
  const rows = new Map(live.map((item) => [item.id, item]));
  const service = {
    get: vi.fn(async (id: Annotation['id']) => rows.get(id) ?? null),
    update: vi.fn(async (id: Annotation['id'], patch: Partial<Annotation>) => ({
      ...rows.get(id)!,
      ...patch,
    })),
    softDelete: vi.fn(async (id: Annotation['id']) => ({
      ...rows.get(id)!,
      deletedAt: iso8601('2026-05-07T00:03:00.000Z'),
    })),
    restoreSnapshot: vi.fn(async (annotation: Annotation) => annotation),
    bulkImport: vi.fn(async (items: readonly Annotation[]) => ({ imported: items.length })),
  };
  return {
    ctx: {
      annotationsService: service as Partial<
        CommandContext['annotationsService']
      > as CommandContext['annotationsService'],
    },
    service,
  };
};

const ann = (overrides: Partial<Annotation> = {}): Annotation => ({
  id: annotationId('ann_1'),
  documentId: documentId('doc_1'),
  kind: 'highlight',
  color: 'yellow',
  selectedText: 'text',
  note: '',
  tags: [],
  favorite: false,
  anchors: [{ kind: 'text-quote', exact: 'text', prefix: '', suffix: '' }],
  createdAt: iso8601('2026-05-07T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-07T00:00:00.000Z'),
  revision: 1,
  deletedAt: null,
  ...overrides,
});

const input = () => ({
  url: 'https://example.com',
  title: 'Example',
  selectedText: 'text',
  anchors: ann().anchors,
});
