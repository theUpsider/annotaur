// @requirement FR-001 FR-002 FR-003 FR-004 FR-007 FR-009 FR-065 FR-066 FR-159 FR-160

import { describe, expect, it } from 'vitest';

import { cssSelector, type AnchorBundle } from './anchor.js';
import {
  ANNOTATION_COLORS,
  createAnnotation,
  isAnnotationColor,
  isAnnotationKind,
  softDeleteAnnotation,
  updateAnnotation,
} from './annotation.js';
import { documentId, iso8601, tagId } from './ids.js';

const anchors = [
  { kind: 'fragment', selector: cssSelector('#selection') },
] as const satisfies AnchorBundle;

describe('annotation factory and mutators', () => {
  it('exports supported colors and kind guards', () => {
    expect(ANNOTATION_COLORS).toEqual(['yellow', 'red', 'green', 'blue', 'orange', 'purple']);
    expect(isAnnotationColor('yellow')).toBe(true);
    expect(isAnnotationColor('red')).toBe(true);
    expect(isAnnotationKind('note')).toBe(true);
    expect(isAnnotationKind('thread')).toBe(false);
  });

  it('matches the exact FR-003 color tuple', () => {
    const fr003Colors = ['yellow', 'red', 'green', 'blue', 'orange', 'purple'] as const;

    expect(ANNOTATION_COLORS).toHaveLength(6);
    expect(ANNOTATION_COLORS).toEqual(fr003Colors);
    expect(isAnnotationColor('purple')).toBe(true);
    expect(isAnnotationColor('teal')).toBe(false);
  });

  it('creates annotations with defaults and revision 1', () => {
    const annotation = createAnnotation({
      documentId: documentId('doc_1'),
      selectedText: 'selected',
      anchors,
    });

    expect(annotation.id).toMatch(/^ann_/u);
    expect(annotation.kind).toBe('highlight');
    expect(annotation.color).toBe('yellow');
    expect(annotation.note).toBe('');
    expect(annotation.tags).toEqual([]);
    expect(annotation.revision).toBe(1);
    expect(annotation.deletedAt).toBeNull();
    expect(annotation.updatedAt).toBe(annotation.createdAt);
  });

  it('creates annotations from explicit input', () => {
    const annotation = createAnnotation({
      documentId: documentId('doc_1'),
      kind: 'note',
      color: 'green',
      selectedText: 'selected',
      note: 'markdown',
      tags: [tagId('tag_1')],
      anchors,
    });

    expect(annotation.kind).toBe('note');
    expect(annotation.color).toBe('green');
    expect(annotation.note).toBe('markdown');
    expect(annotation.tags).toEqual(['tag_1']);
  });

  it('updates annotations by merging patches and bumping revision', () => {
    const created = createAnnotation({
      documentId: documentId('doc_1'),
      selectedText: 'text',
      anchors,
    });
    const updated = updateAnnotation(created, { note: 'changed', tags: [tagId('tag_2')] });

    expect(updated.note).toBe('changed');
    expect(updated.tags).toEqual(['tag_2']);
    expect(updated.revision).toBe(2);
    expect(updated.updatedAt >= created.updatedAt).toBe(true);
    expect(updated.createdAt).toBe(created.createdAt);
  });

  it('soft deletes annotations at a provided timestamp and bumps revision', () => {
    const created = createAnnotation({
      documentId: documentId('doc_1'),
      selectedText: 'text',
      anchors,
    });
    const deletedAt = iso8601('2026-05-06T00:00:00.000Z');
    const deleted = softDeleteAnnotation(created, deletedAt);

    expect(deleted.deletedAt).toBe(deletedAt);
    expect(deleted.updatedAt).toBe(deletedAt);
    expect(deleted.revision).toBe(2);
  });
});
