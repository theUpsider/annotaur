import { cssSelector } from '@shared/anchor.js';
import type { Annotation, CreateAnnotationInput } from '@shared/annotation.js';
import type { DocumentRef } from '@shared/document.js';
import { annotationId, documentId, iso8601, tagId } from '@shared/ids.js';
import type { BackgroundRequest, BackgroundResponse } from '@shared/messages.js';
import type { SyncEnvelope } from '@shared/sync.js';
import type { Tag } from '@shared/tag.js';

export const fixedIso = iso8601('2026-05-06T00:00:00.000Z');
export const fixedDocumentId = documentId('doc_test');
export const fixedAnnotationId = annotationId('ann_test');
export const fixedTagId = tagId('tag_test');

export const annotation: Annotation = {
  id: fixedAnnotationId,
  documentId: fixedDocumentId,
  kind: 'highlight',
  color: 'yellow',
  selectedText: 'annotated text',
  note: 'note',
  tags: [fixedTagId],
  favorite: false,
  anchors: [{ kind: 'fragment', selector: cssSelector('#target') }],
  createdAt: fixedIso,
  updatedAt: fixedIso,
  revision: 1,
  deletedAt: null,
};

export const tag: Tag = {
  id: fixedTagId,
  name: 'research',
  color: 'blue',
  createdAt: fixedIso,
};

export const documentRef: DocumentRef = {
  id: fixedDocumentId,
  url: 'https://example.com/page',
  canonicalUrl: 'https://example.com/page',
  title: 'Example',
  createdAt: fixedIso,
  updatedAt: fixedIso,
};

export const createAnnotationInput: CreateAnnotationInput = {
  documentId: fixedDocumentId,
  selectedText: 'annotated text',
  anchors: [{ kind: 'fragment', selector: cssSelector('#target') }],
};

export const syncEnvelope: SyncEnvelope = {
  schemaVersion: 1,
  exportedAt: fixedIso,
  device: { id: 'device-1', label: 'Test Device' },
  documents: [documentRef],
  annotations: [annotation],
  tags: [tag],
};

export const allRequests: readonly BackgroundRequest[] = [
  { type: 'annotations.list', requestId: 'req-list', documentId: fixedDocumentId },
  { type: 'annotations.create', requestId: 'req-create', input: createAnnotationInput },
  {
    type: 'annotations.update',
    requestId: 'req-update',
    id: fixedAnnotationId,
    patch: { note: 'updated' },
  },
  { type: 'annotations.delete', requestId: 'req-delete', id: fixedAnnotationId },
  { type: 'annotations.bulkDelete', requestId: 'req-bulk-delete', ids: [fixedAnnotationId] },
  { type: 'annotations.restore', requestId: 'req-restore', id: fixedAnnotationId },
  {
    type: 'annotations.bulkSetColor',
    requestId: 'req-bulk-color',
    ids: [fixedAnnotationId],
    color: 'blue',
  },
  {
    type: 'annotations.bulkSetTags',
    requestId: 'req-bulk-tags',
    ids: [fixedAnnotationId],
    tagIds: [fixedTagId],
  },
  {
    type: 'annotations.setFavorite',
    requestId: 'req-favorite',
    id: fixedAnnotationId,
    value: true,
  },
  {
    type: 'annotations.bulkSetFavorite',
    requestId: 'req-bulk-favorite',
    ids: [fixedAnnotationId],
    value: false,
  },
  { type: 'annotations.export', requestId: 'req-export', ids: [fixedAnnotationId], format: 'json' },
  { type: 'annotation.activate', requestId: 'req-activate', id: fixedAnnotationId },
  {
    type: 'annotations.search',
    requestId: 'req-search',
    query: 'text',
    filters: { tagIds: [fixedTagId] },
  },
  {
    type: 'annotations.setTags',
    requestId: 'req-set-tags',
    id: fixedAnnotationId,
    tagIds: [fixedTagId],
  },
  { type: 'annotations.bulkImport', requestId: 'req-bulk-import', annotations: [annotation] },
  { type: 'sidepanel.toggle', requestId: 'req-sidepanel-toggle' },
  { type: 'sidepanel.openWithFocus', requestId: 'req-sidepanel-focus' },
  { type: 'selection.probe', requestId: 'req-selection-probe' },
  { type: 'selection.annotate', requestId: 'req-selection-annotate' },
  {
    type: 'webdav.test',
    requestId: 'req-webdav-test',
    credentials: { url: 'https://dav.example', username: 'user', password: 'pass' },
  },
  { type: 'data.clearAll', requestId: 'req-data-clear' },
  { type: 'tags.list', requestId: 'req-tags-list' },
  { type: 'tags.upsert', requestId: 'req-tags-upsert', tag: { name: 'research', color: 'blue' } },
  { type: 'documents.list', requestId: 'req-documents-list' },
  {
    type: 'documents.upsert',
    requestId: 'req-documents-upsert',
    ref: { url: documentRef.url, canonicalUrl: documentRef.canonicalUrl, title: documentRef.title },
  },
  { type: 'meta.get', requestId: 'req-meta-get' },
  {
    type: 'events.emit',
    requestId: 'req-events-emit',
    event: {
      type: 'highlight.activated',
      id: fixedAnnotationId,
      clientX: 1,
      clientY: 2,
      targetRect: { x: 3, y: 4, width: 5, height: 6 },
    },
  },
  { type: 'sync.export', requestId: 'req-sync-export' },
  { type: 'sync.import', requestId: 'req-sync-import', envelope: syncEnvelope },
  { type: 'sync.now', requestId: 'req-sync-now' },
  { type: 'sync.runNow', requestId: 'req-sync-run-now', reason: 'manual' },
  { type: 'conflicts.list', requestId: 'req-conflicts-list' },
  {
    type: 'conflicts.resolve',
    requestId: 'req-conflicts-resolve',
    id: fixedAnnotationId,
    resolution: 'keep-local',
  },
  {
    type: 'conflicts.resolveBatch',
    requestId: 'req-conflicts-batch',
    ids: [fixedAnnotationId],
    resolution: 'keep-remote',
  },
  { type: 'recovery.snapshotNow', requestId: 'req-recovery-snapshot', reason: 'manual' },
  { type: 'recovery.list', requestId: 'req-recovery-list' },
  { type: 'recovery.delete', requestId: 'req-recovery-delete', id: 'rec_test' },
  { type: 'recovery.restore', requestId: 'req-recovery-restore', id: 'rec_test', mode: 'merge' },
  { type: 'history.undo', requestId: 'req-history-undo' },
  { type: 'history.redo', requestId: 'req-history-redo' },
  { type: 'history.clear', requestId: 'req-history-clear' },
  { type: 'history.getState', requestId: 'req-history-state' },
  { type: 'ping', requestId: 'req-ping' },
];

export const responseFor = (
  type: BackgroundRequest['type'],
  requestId: string,
): BackgroundResponse => {
  switch (type) {
    case 'annotations.list':
      return { type, requestId, annotations: [annotation] };
    case 'annotations.create':
      return { type, requestId, annotation };
    case 'annotations.update':
      return { type, requestId, annotation: { ...annotation, note: 'updated' } };
    case 'annotations.delete':
      return { type, requestId, annotation: { ...annotation, deletedAt: fixedIso } };
    case 'annotations.bulkDelete':
      return { type, requestId, annotations: [annotation] };
    case 'annotations.restore':
      return { type, requestId, annotation };
    case 'annotations.bulkSetColor':
      return { type, requestId, annotations: [annotation] };
    case 'annotations.bulkSetTags':
      return { type, requestId, annotations: [annotation] };
    case 'annotations.setFavorite':
      return { type, requestId, annotation: { ...annotation, favorite: true } };
    case 'annotations.bulkSetFavorite':
      return { type, requestId, annotations: [{ ...annotation, favorite: false }] };
    case 'annotations.export':
      return { type, requestId, content: '{}', mimeType: 'application/json' };
    case 'annotation.activate':
      return { type, requestId, ok: true };
    case 'annotations.search':
      return { type, requestId, results: [annotation] };
    case 'annotations.setTags':
      return { type, requestId, annotation };
    case 'annotations.bulkImport':
      return { type, requestId, imported: 1 };
    case 'sidepanel.toggle':
      return { type, requestId, open: true };
    case 'sidepanel.openWithFocus':
      return { type, requestId, open: true };
    case 'selection.probe':
      return { type, requestId, hasSelection: true, snippet: 'text' };
    case 'selection.annotate':
      return { type, requestId, ok: true };
    case 'webdav.test':
      return { type, requestId, ok: true, latencyMs: 1 };
    case 'data.clearAll':
      return { type, requestId, deleted: { annotations: 0, documents: 0, settings: 0 } };
    case 'tags.list':
      return { type, requestId, tags: [tag] };
    case 'tags.upsert':
      return { type, requestId, tag };
    case 'documents.list':
      return { type, requestId, documents: [documentRef] };
    case 'documents.upsert':
      return { type, requestId, document: documentRef };
    case 'meta.get':
      return {
        type,
        requestId,
        syncIntervalMinutes: 5,
        defaultColor: 'yellow',
        schemaVersion: 1,
        lastSyncedAt: fixedIso,
      };
    case 'events.emit':
      return { type, requestId, ok: true };
    case 'sync.export':
      return { type, requestId, envelope: syncEnvelope };
    case 'sync.import':
      return { type, requestId, imported: 1, conflicts: [] };
    case 'sync.now':
      return { type, requestId, ok: true, lastSyncedAt: fixedIso };
    case 'sync.runNow':
      return {
        type,
        requestId,
        result: {
          pushed: 0,
          pulled: 0,
          deletedRemote: 0,
          deletedLocal: 0,
          conflicts: [],
          errors: [],
        },
      };
    case 'conflicts.list':
      return { type, requestId, conflicts: [] };
    case 'conflicts.resolve':
      return { type, requestId, outcome: { ok: true, resolvedAt: 1 } };
    case 'conflicts.resolveBatch':
      return { type, requestId, result: { resolved: [fixedAnnotationId], failed: [] } };
    case 'recovery.snapshotNow':
      return { type, requestId, snapshot: recoverySnapshot() };
    case 'recovery.list':
      return { type, requestId, snapshots: [recoverySnapshot()] };
    case 'recovery.delete':
      return { type, requestId, ok: true };
    case 'recovery.restore':
      return { type, requestId, restored: 1 };
    case 'history.undo':
      return { type, requestId, ok: true, description: 'Edit annotation' };
    case 'history.redo':
      return { type, requestId, ok: false, reason: 'empty', description: 'Nothing to redo' };
    case 'history.clear':
      return { type, requestId, ok: true };
    case 'history.getState':
      return {
        type,
        requestId,
        snapshot: { canUndo: false, canRedo: false, depth: 0, redoDepth: 0 },
      };
    case 'ping':
      return { type, requestId, ok: true, version: '0.1.0' };
  }
};

const recoverySnapshot = () => ({
  id: 'rec_test',
  createdAt: 1,
  reason: 'manual' as const,
  annotations: [annotation],
  documents: [documentRef],
  tags: [tag],
  sizeBytes: 100,
});
