import { describe, expect, it, vi } from 'vitest';
import type { Annotation, DocumentRef, Tag } from '@shared/index.js';
import { documentId, iso8601, tagId } from '@shared/index.js';

import { optionAnnotations, optionsDefaultSettings } from '../__fixtures__/options-fixtures.js';
import { applyBackup, buildBackup, parseBackup, serializeBackup } from './backup.js';

describe('unified Annotaur backup', () => {
  it('buildBackup includes required fields and excludes syncMetadata', () => {
    /** @requirement FR-032 */
    const backup = sampleBackup();
    expect(backup.schema).toBe('annotaur.backup');
    expect(backup.version).toBe(1);
    expect(backup.app.name).toBe('Annotaur');
    expect('syncMetadata' in backup).toBe(false);
  });

  it('serializeBackup is stable across repeated runs', () => {
    /** @requirement FR-032 */
    const backup = sampleBackup();
    expect(serializeBackup(backup)).toBe(serializeBackup(backup));
  });

  it('parseBackup accepts a serialized backup', () => {
    /** @requirement FR-033 */
    const parsed = parseBackup(serializeBackup(sampleBackup()));
    expect(parsed.ok).toBe(true);
    expect(parsed.ok ? parsed.backup.annotations : []).toHaveLength(2);
  });

  it('parseBackup rejects invalid JSON', () => {
    /** @requirement FR-033 */
    expect(parseBackup('{bad')).toMatchObject({ ok: false, reason: 'invalid-json' });
  });

  it('parseBackup rejects wrong schema strings', () => {
    /** @requirement FR-033 */
    const text = serializeBackup({
      ...sampleBackup(),
      schema: 'annotaur.other' as 'annotaur.backup',
    });
    expect(parseBackup(text)).toMatchObject({ ok: false, reason: 'unknown-schema' });
  });

  it('parseBackup rejects unsupported versions', () => {
    /** @requirement FR-033 */
    const text = serializeBackup({ ...sampleBackup(), version: 999 as 1 });
    expect(parseBackup(text)).toMatchObject({ ok: false, reason: 'unsupported-version' });
  });

  it('parseBackup rejects missing required fields', () => {
    /** @requirement FR-033 */
    expect(parseBackup(JSON.stringify({ schema: 'annotaur.backup', version: 1 }))).toMatchObject({
      ok: false,
      reason: 'malformed',
    });
  });

  it('parseBackup rejects extra top-level fields', () => {
    /** @requirement FR-033 */
    const parsed = parseBackup(JSON.stringify({ ...sampleBackup(), extra: true }));
    expect(parsed).toMatchObject({ ok: false, reason: 'malformed' });
  });

  it('parseBackup rejects annotations that are not arrays', () => {
    /** @requirement FR-033 */
    expect(parseBackup(JSON.stringify({ ...sampleBackup(), annotations: {} }))).toMatchObject({
      ok: false,
      reason: 'malformed',
    });
  });

  it('parseBackup rejects settings that are not objects', () => {
    /** @requirement FR-033 */
    expect(parseBackup(JSON.stringify({ ...sampleBackup(), settings: [] }))).toMatchObject({
      ok: false,
      reason: 'malformed',
    });
  });

  it('parseBackup rejects malformed document and tag rows', () => {
    /** @requirement FR-033 */
    expect(
      parseBackup(JSON.stringify({ ...sampleBackup(), documents: [{ id: 'doc_bad' }] })),
    ).toMatchObject({ ok: false });
    expect(
      parseBackup(JSON.stringify({ ...sampleBackup(), tags: [{ id: 'tag_bad' }] })),
    ).toMatchObject({ ok: false });
  });

  it('parseBackup rejects malformed annotation rows', () => {
    /** @requirement FR-033 */
    const broken = { ...sampleBackup(), annotations: [{ id: 'ann_bad', documentId: 'doc_bad' }] };
    expect(parseBackup(JSON.stringify(broken))).toMatchObject({ ok: false, reason: 'malformed' });
  });

  it('applyBackup merge imports and shallow-merges settings', async () => {
    /** @requirement FR-033 */
    const deps = createApplyDeps();
    const result = await applyBackup(sampleBackup(), deps, { mode: 'merge' });
    expect(result.imported).toBe(2);
    expect(deps.documentsRepo.rows.size).toBe(1);
    expect(deps.tagsRepo.rows.size).toBe(1);
    expect(deps.settingsStore.value.theme).toBe('system');
  });

  it('applyBackup replace clears existing data before importing', async () => {
    /** @requirement FR-033 */
    const deps = createApplyDeps();
    deps.documentsRepo.rows.set(documentId('doc_old'), sampleDocuments()[0]!);
    deps.tagsRepo.rows.set(tagId('tag_old'), sampleTags()[0]!);
    await applyBackup(sampleBackup(), deps, { mode: 'replace' });
    expect(deps.annotationsRepo.clear).toHaveBeenCalledTimes(1);
    expect(deps.documentsRepo.rows.has(documentId('doc_old'))).toBe(false);
    expect(deps.tagsRepo.rows.has(tagId('tag_old'))).toBe(false);
  });

  it('applyBackup merge is idempotent for the same backup', async () => {
    /** @requirement FR-033 */
    const deps = createApplyDeps();
    await applyBackup(sampleBackup(), deps, { mode: 'merge' });
    await applyBackup(sampleBackup(), deps, { mode: 'merge' });
    expect(deps.annotationsService.rows.size).toBe(2);
    expect(deps.documentsRepo.rows.size).toBe(1);
  });
});

const sampleBackup = () =>
  buildBackup({
    exportedAt: 1,
    appVersion: '0.1.0',
    annotations: optionAnnotations().slice(0, 2),
    documents: sampleDocuments(),
    tags: sampleTags(),
    settings: Object.fromEntries(Object.entries(optionsDefaultSettings())),
  });

const sampleDocuments = (): readonly DocumentRef[] => [
  {
    id: documentId('doc_options_a'),
    url: 'https://example.com',
    canonicalUrl: 'https://example.com',
    title: 'Example',
    createdAt: iso8601('2026-05-06T00:00:00.000Z'),
    updatedAt: iso8601('2026-05-06T00:00:00.000Z'),
  },
];

const sampleTags = (): readonly Tag[] => [
  {
    id: tagId('tag_backup'),
    name: 'backup',
    color: 'blue',
    createdAt: iso8601('2026-05-06T00:00:00.000Z'),
  },
];

const createApplyDeps = () => {
  const annotations = new Map<Annotation['id'], Annotation>();
  const documentsMap = new Map<DocumentRef['id'], DocumentRef>();
  const tagsMap = new Map<Tag['id'], Tag>();
  return {
    annotationsService: {
      rows: annotations,
      bulkImport: vi.fn(async (rows: readonly Annotation[]) => {
        rows.forEach((row) => annotations.set(row.id, row));
        return { imported: rows.length };
      }),
    },
    annotationsRepo: { clear: vi.fn(async () => annotations.clear()) },
    documentsRepo: {
      rows: documentsMap,
      put: vi.fn(async (document: DocumentRef) => {
        documentsMap.set(document.id, document);
      }),
      clear: vi.fn(async () => documentsMap.clear()),
    },
    tagsRepo: {
      rows: tagsMap,
      upsert: vi.fn(async (tag: Tag) => {
        tagsMap.set(tag.id, tag);
        return tag;
      }),
      clear: vi.fn(async () => tagsMap.clear()),
    },
    settingsStore: {
      value: {} as Record<string, unknown>,
      set(settings: Record<string, unknown>) {
        this.value = settings;
      },
      merge(settings: Record<string, unknown>) {
        this.value = { ...this.value, ...settings };
      },
      clear() {
        this.value = {};
      },
    },
  };
};
