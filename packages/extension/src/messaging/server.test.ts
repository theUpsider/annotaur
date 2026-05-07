import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../tests/fixtures/mock-browser.js';
import {
  allRequests,
  annotation,
  documentRef,
  fixedIso,
  responseFor,
  syncEnvelope,
  tag,
} from '../../tests/fixtures/messages.js';
import type { HandlerMap } from './server.js';

let mockBrowser: MockBrowser;

const loadServer = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  return import('./server.js');
};

afterEach(() => {
  vi.doUnmock('webextension-polyfill');
});

describe('messaging server', () => {
  it('registers exhaustive handlers and handles all defined request types', async () => {
    /** @requirement FR-023 FR-034 FR-049 FR-059 FR-063 FR-132 */
    const { registerBackgroundHandlers } = await loadServer();
    const handlers = createHandlers();

    registerBackgroundHandlers(handlers);

    for (const request of allRequests) {
      const response = await mockBrowser.dispatchRuntimeMessage({
        kind: 'annotaur:request',
        requestId: request.requestId,
        payload: request,
      });
      expect(response).toEqual({
        kind: 'annotaur:response',
        requestId: request.requestId,
        ok: true,
        payload: responseFor(request.type, request.requestId),
      });
    }
  });

  it('returns undefined for non-Annotaur messages', async () => {
    /** @requirement NFR-001 */
    const { registerBackgroundHandlers } = await loadServer();
    registerBackgroundHandlers(createHandlers());

    await expect(mockBrowser.dispatchRuntimeMessage({ hello: 'world' })).resolves.toBeUndefined();
  });

  it('returns structured errors for unknown request types', async () => {
    /** @requirement FR-133 NFR-001 */
    const { registerBackgroundHandlers } = await loadServer();
    registerBackgroundHandlers(createHandlers());

    const response = await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:request',
      requestId: 'wire-unknown',
      payload: { type: 'unknown.type', requestId: 'payload-unknown' },
    });

    expect(response).toEqual({
      kind: 'annotaur:response',
      requestId: 'wire-unknown',
      ok: false,
      error: {
        name: 'MessagingError',
        message: 'Unknown request type: unknown.type',
        code: 'messaging/unknown-type',
      },
    });
  });

  it('serializes handler exceptions', async () => {
    /** @requirement FR-133 */
    const { registerBackgroundHandlers } = await loadServer();
    const { DomainError } = await import('@shared/errors.js');
    const handlers = {
      ...createHandlers(),
      'tags.list': async () => {
        throw new DomainError('domain/broken', 'Handler failed');
      },
    } satisfies HandlerMap;

    registerBackgroundHandlers(handlers);

    await expect(
      mockBrowser.dispatchRuntimeMessage({
        kind: 'annotaur:request',
        requestId: 'wire-tags',
        payload: { type: 'tags.list', requestId: 'payload-tags' },
      }),
    ).resolves.toEqual({
      kind: 'annotaur:response',
      requestId: 'wire-tags',
      ok: false,
      error: { name: 'DomainError', message: 'Handler failed', code: 'domain/broken' },
    });
  });

  it('unsubscribes registered background handlers', async () => {
    /** @requirement NFR-001 */
    const { registerBackgroundHandlers } = await loadServer();

    const unsubscribe = registerBackgroundHandlers(createHandlers());
    unsubscribe();

    expect(mockBrowser.runtime.onMessage.removeListener).toHaveBeenCalledTimes(1);
    await expect(
      mockBrowser.dispatchRuntimeMessage({
        kind: 'annotaur:request',
        requestId: 'wire-tags',
        payload: { type: 'tags.list', requestId: 'payload-tags' },
      }),
    ).resolves.toBeUndefined();
  });

  it('broadcasts events to runtime listeners and every tab', async () => {
    /** @requirement FR-043 FR-065 FR-066 */
    const { broadcastBackgroundEvent } = await loadServer();
    mockBrowser.setTabs([{ id: 1 }, { id: 2 }, {}]);

    await broadcastBackgroundEvent({ type: 'annotation.created', annotation });

    const wireEvent = {
      kind: 'annotaur:event',
      payload: { type: 'annotation.created', annotation },
    };
    expect(mockBrowser.runtime.sendMessage).toHaveBeenCalledWith(wireEvent);
    expect(mockBrowser.tabs.query).toHaveBeenCalledWith({});
    expect(mockBrowser.tabs.sendMessage).toHaveBeenCalledWith(1, wireEvent);
    expect(mockBrowser.tabs.sendMessage).toHaveBeenCalledWith(2, wireEvent);
    expect(mockBrowser.tabs.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('swallows per-tab broadcast failures and continues', async () => {
    /** @requirement FR-043 NFR-001 */
    const { broadcastBackgroundEvent } = await loadServer();
    mockBrowser.setTabs([{ id: 1 }, { id: 2 }, { id: 3 }]);
    mockBrowser.tabs.sendMessage.mockImplementation(async (tabId: number) => {
      if (tabId === 2) {
        throw new Error('no listener');
      }
      return undefined;
    });

    await expect(
      broadcastBackgroundEvent({ type: 'sync.status', state: 'idle' }),
    ).resolves.toBeUndefined();

    expect(mockBrowser.tabs.sendMessage).toHaveBeenCalledTimes(3);
  });
});

const createHandlers = (): HandlerMap => ({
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
    annotation: { ...annotation, ...req.patch },
  }),
  'annotations.delete': async (req) => ({
    type: 'annotations.delete',
    requestId: req.requestId,
    annotation: { ...annotation, deletedAt: fixedIso },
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
    content: '{}',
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
  'tags.list': async (req) => ({ type: 'tags.list', requestId: req.requestId, tags: [tag] }),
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
    snapshots: [
      {
        id: 'rec_test',
        createdAt: 1,
        reason: 'manual',
        annotations: [annotation],
        documents: [documentRef],
        tags: [tag],
        sizeBytes: 100,
      },
    ],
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
  'history.undo': async (req) => ({
    type: 'history.undo',
    requestId: req.requestId,
    ok: true,
    description: 'Edit annotation',
  }),
  'history.redo': async (req) => ({
    type: 'history.redo',
    requestId: req.requestId,
    ok: false,
    reason: 'empty',
    description: 'Nothing to redo',
  }),
  'history.clear': async (req) => ({ type: 'history.clear', requestId: req.requestId, ok: true }),
  'history.getState': async (req) => ({
    type: 'history.getState',
    requestId: req.requestId,
    snapshot: { canUndo: false, canRedo: false, depth: 0, redoDepth: 0 },
  }),
  ping: async (req) => ({ type: 'ping', requestId: req.requestId, ok: true, version: '0.1.0' }),
});
