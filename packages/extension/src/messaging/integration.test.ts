import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../tests/fixtures/mock-browser.js';
import {
  annotation,
  documentRef,
  fixedDocumentId,
  fixedIso,
  syncEnvelope,
  tag,
} from '../../tests/fixtures/messages.js';
import type { HandlerMap } from './server.js';

let mockBrowser: MockBrowser;

const loadMessagingModules = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  const [client, server] = await Promise.all([import('./client.js'), import('./server.js')]);
  return { client, server };
};

afterEach(() => {
  vi.doUnmock('webextension-polyfill');
});

describe('messaging integration', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'round-trip-id' });
  });

  it('round-trips a client request through the registered background server', async () => {
    /** @requirement FR-023 FR-034 FR-132 FR-133 */
    const { client, server } = await loadMessagingModules();
    const handlers = createIntegrationHandlers();

    server.registerBackgroundHandlers(handlers);

    const response = await client.sendBackgroundRequest({
      type: 'annotations.list',
      requestId: 'caller-id',
      documentId: fixedDocumentId,
    });

    expect(response).toEqual({
      type: 'annotations.list',
      requestId: 'round-trip-id',
      annotations: [annotation],
    });
  });

  it('round-trips server errors through client deserialization', async () => {
    /** @requirement FR-133 NFR-001 */
    const { client, server } = await loadMessagingModules();
    const handlers = {
      ...createIntegrationHandlers(),
      'annotations.list': async () => {
        throw new Error('boom');
      },
    } satisfies HandlerMap;

    server.registerBackgroundHandlers(handlers);

    await expect(
      client.sendBackgroundRequest({
        type: 'annotations.list',
        requestId: 'caller-id',
        documentId: fixedDocumentId,
      }),
    ).rejects.toMatchObject({
      code: 'messaging/error',
      message: 'boom',
    });
  });
});

const createIntegrationHandlers = (): HandlerMap => ({
  'annotations.list': async (req) => ({
    type: 'annotations.list',
    requestId: req.requestId,
    annotations: [annotation],
  }),
  'annotations.create': async (req) => ({
    type: 'annotations.create',
    requestId: req.requestId,
    annotation,
  }),
  'annotations.update': async (req) => ({
    type: 'annotations.update',
    requestId: req.requestId,
    annotation,
  }),
  'annotations.delete': async (req) => ({
    type: 'annotations.delete',
    requestId: req.requestId,
    annotation,
  }),
  'annotations.bulkDelete': async (req) => ({
    type: 'annotations.bulkDelete',
    requestId: req.requestId,
    annotations: [annotation],
  }),
  'annotations.restore': async (req) => ({
    type: 'annotations.restore',
    requestId: req.requestId,
    annotation,
  }),
  'annotations.bulkSetColor': async (req) => ({
    type: 'annotations.bulkSetColor',
    requestId: req.requestId,
    annotations: [annotation],
  }),
  'annotations.bulkSetTags': async (req) => ({
    type: 'annotations.bulkSetTags',
    requestId: req.requestId,
    annotations: [{ ...annotation, tags: req.tagIds }],
  }),
  'annotations.setFavorite': async (req) => ({
    type: 'annotations.setFavorite',
    requestId: req.requestId,
    annotation: { ...annotation, favorite: req.value },
  }),
  'annotations.bulkSetFavorite': async (req) => ({
    type: 'annotations.bulkSetFavorite',
    requestId: req.requestId,
    annotations: [{ ...annotation, favorite: req.value }],
  }),
  'annotations.export': async (req) => ({
    type: 'annotations.export',
    requestId: req.requestId,
    content: req.format,
    mimeType: req.format === 'json' ? 'application/json' : 'text/markdown',
  }),
  'annotation.activate': async (req) => ({
    type: 'annotation.activate',
    requestId: req.requestId,
    ok: true,
  }),
  'annotations.search': async (req) => ({
    type: 'annotations.search',
    requestId: req.requestId,
    results: [annotation],
  }),
  'annotations.setTags': async (req) => ({
    type: 'annotations.setTags',
    requestId: req.requestId,
    annotation,
  }),
  'annotations.bulkImport': async (req) => ({
    type: 'annotations.bulkImport',
    requestId: req.requestId,
    imported: req.annotations.length,
  }),
  'sidepanel.toggle': async (req) => ({
    type: 'sidepanel.toggle',
    requestId: req.requestId,
    open: true,
  }),
  'sidepanel.openWithFocus': async (req) => ({
    type: 'sidepanel.openWithFocus',
    requestId: req.requestId,
    open: true,
  }),
  'selection.probe': async (req) => ({
    type: 'selection.probe',
    requestId: req.requestId,
    hasSelection: true,
    snippet: 'text',
  }),
  'selection.annotate': async (req) => ({
    type: 'selection.annotate',
    requestId: req.requestId,
    ok: true,
  }),
  'webdav.test': async (req) => ({
    type: 'webdav.test',
    requestId: req.requestId,
    ok: true,
    latencyMs: 1,
  }),
  'data.clearAll': async (req) => ({
    type: 'data.clearAll',
    requestId: req.requestId,
    deleted: { annotations: 0, documents: 0, settings: 0 },
  }),
  'tags.list': async (req) => ({ type: 'tags.list', requestId: req.requestId, tags: [] }),
  'tags.upsert': async (req) => ({ type: 'tags.upsert', requestId: req.requestId, tag }),
  'documents.list': async (req) => ({
    type: 'documents.list',
    requestId: req.requestId,
    documents: [documentRef],
  }),
  'documents.upsert': async (req) => ({
    type: 'documents.upsert',
    requestId: req.requestId,
    document: documentRef,
  }),
  'meta.get': async (req) => ({
    type: 'meta.get',
    requestId: req.requestId,
    syncIntervalMinutes: 5,
    defaultColor: 'yellow',
    schemaVersion: 1,
    lastSyncedAt: fixedIso,
  }),
  'events.emit': async (req) => ({ type: 'events.emit', requestId: req.requestId, ok: true }),
  'sync.export': async (req) => ({
    type: 'sync.export',
    requestId: req.requestId,
    envelope: syncEnvelope,
  }),
  'sync.import': async (req) => ({
    type: 'sync.import',
    requestId: req.requestId,
    imported: req.envelope.annotations.length,
    conflicts: [],
  }),
  'sync.now': async (req) => ({
    type: 'sync.now',
    requestId: req.requestId,
    ok: true,
    lastSyncedAt: fixedIso,
  }),
  'sync.runNow': async (req) => ({
    type: 'sync.runNow',
    requestId: req.requestId,
    result: { pushed: 0, pulled: 0, deletedRemote: 0, deletedLocal: 0, conflicts: [], errors: [] },
  }),
  'conflicts.list': async (req) => ({
    type: 'conflicts.list',
    requestId: req.requestId,
    conflicts: [],
  }),
  'conflicts.resolve': async (req) => ({
    type: 'conflicts.resolve',
    requestId: req.requestId,
    outcome: { ok: true, resolvedAt: 1 },
  }),
  'conflicts.resolveBatch': async (req) => ({
    type: 'conflicts.resolveBatch',
    requestId: req.requestId,
    result: { resolved: req.ids, failed: [] },
  }),
  'recovery.snapshotNow': async (req) => ({
    type: 'recovery.snapshotNow',
    requestId: req.requestId,
    snapshot: {
      id: 'rec_test',
      createdAt: 1,
      reason: 'manual',
      annotations: [annotation],
      documents: [documentRef],
      tags: [tag],
      sizeBytes: 100,
    },
  }),
  'recovery.list': async (req) => ({
    type: 'recovery.list',
    requestId: req.requestId,
    snapshots: [],
  }),
  'recovery.delete': async (req) => ({
    type: 'recovery.delete',
    requestId: req.requestId,
    ok: true,
  }),
  'recovery.restore': async (req) => ({
    type: 'recovery.restore',
    requestId: req.requestId,
    restored: 1,
  }),
  'history.undo': async (req) => ({ type: 'history.undo', requestId: req.requestId, ok: true }),
  'history.redo': async (req) => ({ type: 'history.redo', requestId: req.requestId, ok: true }),
  'history.clear': async (req) => ({ type: 'history.clear', requestId: req.requestId, ok: true }),
  'history.getState': async (req) => ({
    type: 'history.getState',
    requestId: req.requestId,
    snapshot: { canUndo: false, canRedo: false, depth: 0, redoDepth: 0 },
  }),
  ping: async (req) => ({ type: 'ping', requestId: req.requestId, ok: true, version: '0.1.0' }),
});
