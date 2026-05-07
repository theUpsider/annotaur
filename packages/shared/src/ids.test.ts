// @requirement FR-007 FR-008 FR-009 FR-159 FR-160

import { describe, expect, it } from 'vitest';

import {
  annotationId,
  compareIso,
  documentId,
  isAnnotationId,
  isDocumentId,
  isIso8601,
  newAnnotationId,
  newDocumentId,
  newId,
  nowIso,
  parseIso,
  type Iso8601,
} from './ids.js';

describe('ids', () => {
  it('brands raw identifiers and guards prefixes', () => {
    expect(isAnnotationId(annotationId('ann_123'))).toBe(true);
    expect(isAnnotationId(documentId('doc_123'))).toBe(false);
    expect(isAnnotationId('ann_')).toBe(false);
    expect(isDocumentId(newDocumentId())).toBe(true);
  });

  it('generates prefixed UUID identifiers', () => {
    expect(newId('custom_')).toMatch(/^custom_[0-9a-f-]{36}$/u);
    expect(isAnnotationId(newAnnotationId())).toBe(true);
  });

  it('creates parseable ISO timestamps', () => {
    const value = nowIso();
    expect(isIso8601(value)).toBe(true);
    expect(parseIso(value)).toBeInstanceOf(Date);
    expect(parseIso('2026-01-01')).toBeNull();
    expect(parseIso('not-a-date')).toBeNull();
  });

  it('compares ISO timestamps lexically in chronological order', () => {
    const early = '2026-01-01T00:00:00.000Z' as Iso8601;
    const late = '2026-01-01T00:00:01.000Z' as Iso8601;

    expect(compareIso(early, late)).toBe(-1);
    expect(compareIso(late, early)).toBe(1);
    expect(compareIso(early, early)).toBe(0);
  });
});
