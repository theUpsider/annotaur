// @requirement FR-023 FR-034 FR-043 FR-049 FR-059 FR-063 FR-065 FR-066 FR-132 FR-133

import { describe, expect, expectTypeOf, it } from 'vitest';

import { cssSelector, type AnchorBundle } from './anchor.js';
import { type Annotation } from './annotation.js';
import { type DocumentRef } from './document.js';
import { annotationId, documentId, iso8601, tagId } from './ids.js';
import {
  defineEvent,
  defineRequest,
  type BackgroundEvent,
  type BackgroundRequest,
  type ResponseFor,
} from './messages.js';
import { type SyncEnvelope } from './sync.js';
import { type Tag } from './tag.js';

const time = iso8601('2026-05-06T00:00:00.000Z');
const anchors = [
  { kind: 'fragment', selector: cssSelector('#selection') },
] as const satisfies AnchorBundle;
const annotation: Annotation = {
  id: annotationId('ann_1'),
  documentId: documentId('doc_1'),
  kind: 'highlight',
  color: 'yellow',
  selectedText: 'selected',
  note: '',
  tags: [],
  favorite: false,
  anchors,
  createdAt: time,
  updatedAt: time,
  revision: 1,
  deletedAt: null,
};
const tag: Tag = { id: tagId('tag_1'), name: 'tag', createdAt: time };
const documentRef: DocumentRef = {
  id: documentId('doc_1'),
  url: 'https://example.com/',
  canonicalUrl: 'https://example.com/',
  title: 'Example',
  createdAt: time,
  updatedAt: time,
};
const envelope: SyncEnvelope = {
  schemaVersion: 1,
  exportedAt: time,
  device: { id: 'device', label: 'Device' },
  documents: [documentRef],
  annotations: [annotation],
  tags: [tag],
};

describe('message contracts', () => {
  it('maps request types to their response payloads', () => {
    expectTypeOf<ResponseFor<'annotations.list'>['type']>().toEqualTypeOf<'annotations.list'>();
    expectTypeOf<ResponseFor<'annotations.list'>['annotations']>().toEqualTypeOf<
      readonly Annotation[]
    >();

    const response = {
      type: 'annotations.list',
      requestId: 'request-1',
      annotations: [annotation],
    } satisfies ResponseFor<'annotations.list'>;

    expect(response.annotations).toHaveLength(1);
  });

  it('defines supported requests with request IDs', () => {
    const requests = [
      defineRequest({ type: 'annotations.list', requestId: '1', documentId: documentId('doc_1') }),
      defineRequest({ type: 'annotations.list', requestId: '1-url', url: 'https://example.com/' }),
      defineRequest({
        type: 'annotations.create',
        requestId: '2',
        input: { documentId: documentId('doc_1'), selectedText: 'text', anchors },
      }),
      defineRequest({
        type: 'annotations.update',
        requestId: '3',
        id: annotationId('ann_1'),
        patch: { color: 'green' },
      }),
      defineRequest({ type: 'annotations.delete', requestId: '4', id: annotationId('ann_1') }),
      defineRequest({
        type: 'annotations.restore',
        requestId: '4-restore',
        id: annotationId('ann_1'),
      }),
      defineRequest({
        type: 'annotations.search',
        requestId: '5',
        query: 'text',
        filters: { tagIds: [tagId('tag_1')], color: 'yellow', kind: 'highlight' },
      }),
      defineRequest({
        type: 'annotations.setTags',
        requestId: '5-tags',
        id: annotationId('ann_1'),
        tagIds: [tagId('tag_1')],
      }),
      defineRequest({
        type: 'annotations.setFavorite',
        requestId: '5-favorite',
        id: annotationId('ann_1'),
        value: true,
      }),
      defineRequest({
        type: 'annotations.bulkSetFavorite',
        requestId: '5-bulk-favorite',
        ids: [annotationId('ann_1')],
        value: false,
      }),
      defineRequest({
        type: 'annotations.bulkImport',
        requestId: '5-import',
        annotations: [annotation],
      }),
      defineRequest({ type: 'tags.list', requestId: '6' }),
      defineRequest({ type: 'tags.upsert', requestId: '7', tag: { name: 'tag', color: 'blue' } }),
      defineRequest({ type: 'documents.list', requestId: '7-docs' }),
      defineRequest({
        type: 'documents.upsert',
        requestId: '8',
        ref: {
          url: 'https://example.com/',
          canonicalUrl: 'https://example.com/',
          title: 'Example',
        },
      }),
      defineRequest({ type: 'meta.get', requestId: '8-meta' }),
      defineRequest({
        type: 'events.emit',
        requestId: '8-event',
        event: {
          type: 'highlight.activated',
          id: annotationId('ann_1'),
          clientX: 10,
          clientY: 20,
          targetRect: { x: 1, y: 2, width: 3, height: 4 },
        },
      }),
      defineRequest({ type: 'sync.export', requestId: '9' }),
      defineRequest({ type: 'sync.import', requestId: '10', envelope }),
      defineRequest({ type: 'sync.now', requestId: '11' }),
      defineRequest({ type: 'ping', requestId: '12' }),
    ] satisfies readonly BackgroundRequest[];

    expect(requests.map((request) => request.type)).toEqual([
      'annotations.list',
      'annotations.list',
      'annotations.create',
      'annotations.update',
      'annotations.delete',
      'annotations.restore',
      'annotations.search',
      'annotations.setTags',
      'annotations.setFavorite',
      'annotations.bulkSetFavorite',
      'annotations.bulkImport',
      'tags.list',
      'tags.upsert',
      'documents.list',
      'documents.upsert',
      'meta.get',
      'events.emit',
      'sync.export',
      'sync.import',
      'sync.now',
      'ping',
    ]);
  });

  it('defines broadcast events', () => {
    const events = [
      defineEvent({ type: 'annotation.created', annotation }),
      defineEvent({ type: 'annotation.updated', annotation }),
      defineEvent({
        type: 'annotation.deleted',
        id: annotationId('ann_1'),
        documentId: documentId('doc_1'),
      }),
      defineEvent({
        type: 'highlight.activated',
        id: annotationId('ann_1'),
        clientX: 10,
        clientY: 20,
        targetRect: { x: 1, y: 2, width: 3, height: 4 },
      }),
      defineEvent({ type: 'sync.status', state: 'idle' }),
      defineEvent({ type: 'sync.status', state: 'error', error: 'failed' }),
      defineEvent({ type: 'command.create-annotation', source: 'shortcut', tabId: 1 }),
      defineEvent({ type: 'command.create-annotation', source: 'context-menu' }),
      defineEvent({ type: 'command.undo', tabId: 1 }),
      defineEvent({ type: 'command.redo', tabId: 1 }),
      defineEvent({ type: 'command.toggle-sidepanel', tabId: 1 }),
      defineEvent({ type: 'sync.tick' }),
    ] satisfies readonly BackgroundEvent[];

    expect(events).toHaveLength(12);
  });

  it('types command and sync events as background events', () => {
    /** @requirement FR-070 FR-073 FR-074 FR-132 */
    expectTypeOf<Extract<BackgroundEvent, { type: 'command.create-annotation' }>>().toMatchTypeOf<{
      readonly source: 'shortcut' | 'context-menu';
      readonly tabId?: number;
    }>();
    expectTypeOf<Extract<BackgroundEvent, { type: 'sync.tick' }>>().toMatchTypeOf<{
      readonly type: 'sync.tick';
    }>();
  });
});
