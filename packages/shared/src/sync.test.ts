// @requirement FR-029 FR-032 FR-033 FR-034 FR-037 FR-088 FR-094 FR-095 FR-175 FR-180

import { describe, expect, it } from 'vitest';

import { cssSelector, type AnchorBundle } from './anchor.js';
import { type Annotation } from './annotation.js';
import { type DocumentRef } from './document.js';
import { SyncEnvelopeSchemaError } from './errors.js';
import { annotationId, documentId, iso8601, tagId } from './ids.js';
import { detectConflict, parseSyncEnvelope, type SyncEnvelope } from './sync.js';
import { type Tag } from './tag.js';

const time1 = iso8601('2026-05-06T00:00:00.000Z');
const time2 = iso8601('2026-05-06T00:00:01.000Z');
const anchors = [
  { kind: 'fragment', selector: cssSelector('#quote') },
] as const satisfies AnchorBundle;

const documentRef: DocumentRef = {
  id: documentId('doc_1'),
  url: 'https://example.com/page?b=2&a=1',
  canonicalUrl: 'https://example.com/page?a=1&b=2',
  title: 'Example',
  createdAt: time1,
  updatedAt: time1,
};

const annotation: Annotation = {
  id: annotationId('ann_1'),
  documentId: documentId('doc_1'),
  kind: 'highlight',
  color: 'yellow',
  selectedText: 'quote',
  note: '',
  tags: [tagId('tag_1')],
  favorite: false,
  anchors,
  createdAt: time1,
  updatedAt: time1,
  revision: 1,
  deletedAt: null,
};

const tag: Tag = { id: tagId('tag_1'), name: 'research', color: 'blue', createdAt: time1 };

const envelope: SyncEnvelope = {
  schemaVersion: 1,
  exportedAt: time2,
  device: { id: 'device-1', label: 'Laptop' },
  documents: [documentRef],
  annotations: [annotation],
  tags: [tag],
};

describe('detectConflict', () => {
  it('returns null for identical revision and updatedAt', () => {
    expect(detectConflict(annotation, { ...annotation })).toBeNull();
  });

  it('detects concurrent edits when revisions match but timestamps differ', () => {
    expect(detectConflict(annotation, { ...annotation, updatedAt: time2 })?.kind).toBe(
      'concurrent',
    );
  });

  it('detects remote-newer revisions', () => {
    expect(detectConflict(annotation, { ...annotation, revision: 2 })?.kind).toBe('remote-newer');
  });

  it('detects local-newer revisions', () => {
    expect(
      detectConflict({ ...annotation, revision: 3 }, { ...annotation, revision: 2 })?.kind,
    ).toBe('local-newer');
  });

  it('ignores timestamp order when revision differs', () => {
    expect(
      detectConflict(
        { ...annotation, revision: 2, updatedAt: time1 },
        { ...annotation, updatedAt: time2 },
      )?.kind,
    ).toBe('local-newer');
  });
});

describe('parseSyncEnvelope', () => {
  it('accepts a valid sync envelope', () => {
    expect(parseSyncEnvelope(envelope)).toBe(envelope);
  });

  it('accepts tombstoned annotations and tags without colors', () => {
    const parsed = parseSyncEnvelope({
      ...envelope,
      annotations: [{ ...annotation, deletedAt: time2 }],
      tags: [{ id: tagId('tag_2'), name: 'plain', createdAt: time1 }],
    });

    expect(parsed.annotations[0]?.deletedAt).toBe(time2);
    expect(parsed.tags[0]?.name).toBe('plain');
  });

  it('rejects malformed envelopes with SyncEnvelopeSchemaError', () => {
    expect(() => parseSyncEnvelope({ ...envelope, schemaVersion: 2 })).toThrow(
      SyncEnvelopeSchemaError,
    );
    expect(() => parseSyncEnvelope({ ...envelope, exportedAt: 'bad-date' })).toThrow(
      SyncEnvelopeSchemaError,
    );
    expect(() => parseSyncEnvelope({ ...envelope, device: { id: '', label: 'Laptop' } })).toThrow(
      SyncEnvelopeSchemaError,
    );
  });

  it('rejects invalid nested documents, annotations, and tags', () => {
    expect(() =>
      parseSyncEnvelope({ ...envelope, documents: [{ ...documentRef, id: 'bad' }] }),
    ).toThrow(SyncEnvelopeSchemaError);
    expect(() =>
      parseSyncEnvelope({ ...envelope, annotations: [{ ...annotation, revision: 0 }] }),
    ).toThrow(SyncEnvelopeSchemaError);
    expect(() => parseSyncEnvelope({ ...envelope, tags: [{ ...tag, name: '' }] })).toThrow(
      SyncEnvelopeSchemaError,
    );
  });
});
