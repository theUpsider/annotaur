import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { AnnotationsService } from '@/core/annotations/index.js';
import type { DocumentsRepository, MetaRepository, TagsRepository } from '@/storage/index.js';
import type { HandlerMap } from '@/messaging/server.js';

import {
  annotation,
  documentRef,
  fixedAnnotationId,
  fixedDocumentId,
  fixedIso,
  fixedTagId,
  tag,
} from '../../tests/fixtures/messages.js';
import { wireMessagingHandlers } from './messaging-bridge.js';

describe('messaging bridge', () => {
  it('returns an exhaustive HandlerMap', () => {
    /** @requirement FR-023 FR-034 FR-043 FR-049 FR-059 FR-063 FR-065 FR-066 FR-132 FR-133 */
    const { handlers } = createHarness();
    expectTypeOf(handlers).toEqualTypeOf<HandlerMap>();
    expect(Object.keys(handlers)).toEqual([
      'annotations.list',
      'annotations.create',
      'annotations.update',
      'annotations.delete',
      'annotations.bulkDelete',
      'annotations.restore',
      'annotations.bulkSetColor',
      'annotations.bulkSetTags',
      'annotations.setFavorite',
      'annotations.bulkSetFavorite',
      'annotations.export',
      'annotation.activate',
      'annotations.search',
      'annotations.setTags',
      'annotations.bulkImport',
      'sidepanel.toggle',
      'sidepanel.openWithFocus',
      'selection.probe',
      'selection.annotate',
      'webdav.test',
      'data.clearAll',
      'tags.list',
      'tags.upsert',
      'documents.list',
      'documents.upsert',
      'meta.get',
      'events.emit',
      'sync.export',
      'sync.import',
      'sync.now',
      'sync.runNow',
      'conflicts.list',
      'conflicts.resolve',
      'conflicts.resolveBatch',
      'recovery.snapshotNow',
      'recovery.list',
      'recovery.delete',
      'recovery.restore',
      'history.undo',
      'history.redo',
      'history.clear',
      'history.getState',
      'ping',
    ]);
  });

  it('delegates annotation requests to AnnotationsService', async () => {
    /** @requirement FR-023 FR-034 FR-043 FR-063 FR-065 FR-066 */
    const { handlers, serviceMocks } = createHarness();

    await handlers['annotations.list'](
      { type: 'annotations.list', requestId: '1', documentId: fixedDocumentId },
      { sender: {} },
    );
    await handlers['annotations.create'](
      {
        type: 'annotations.create',
        requestId: '2',
        input: { ...annotation, url: documentRef.url, title: documentRef.title },
      },
      { sender: {} },
    );
    await handlers['annotations.update'](
      { type: 'annotations.update', requestId: '3', id: fixedAnnotationId, patch: { note: 'n' } },
      { sender: {} },
    );
    await handlers['annotations.delete'](
      { type: 'annotations.delete', requestId: '4', id: fixedAnnotationId },
      { sender: {} },
    );
    await handlers['annotations.bulkDelete'](
      { type: 'annotations.bulkDelete', requestId: '4b', ids: [fixedAnnotationId] },
      { sender: {} },
    );
    await handlers['annotations.restore'](
      { type: 'annotations.restore', requestId: '5', id: fixedAnnotationId },
      { sender: {} },
    );
    await handlers['annotations.search'](
      { type: 'annotations.search', requestId: '6', query: 'text' },
      { sender: {} },
    );
    await handlers['annotations.setTags'](
      { type: 'annotations.setTags', requestId: '7', id: fixedAnnotationId, tagIds: [fixedTagId] },
      { sender: {} },
    );
    await handlers['annotations.bulkImport'](
      { type: 'annotations.bulkImport', requestId: '8', annotations: [annotation] },
      { sender: {} },
    );
    await handlers['annotations.bulkSetColor'](
      { type: 'annotations.bulkSetColor', requestId: '9', ids: [fixedAnnotationId], color: 'blue' },
      { sender: {} },
    );
    await handlers['annotations.bulkSetTags'](
      {
        type: 'annotations.bulkSetTags',
        requestId: '10',
        ids: [fixedAnnotationId],
        tagIds: [fixedTagId],
      },
      { sender: {} },
    );
    await handlers['annotations.setFavorite'](
      {
        type: 'annotations.setFavorite',
        requestId: '10a',
        id: fixedAnnotationId,
        value: true,
      },
      { sender: {} },
    );
    await handlers['annotations.bulkSetFavorite'](
      {
        type: 'annotations.bulkSetFavorite',
        requestId: '10b',
        ids: [fixedAnnotationId],
        value: false,
      },
      { sender: {} },
    );
    await handlers['annotations.export'](
      { type: 'annotations.export', requestId: '11', ids: [fixedAnnotationId], format: 'markdown' },
      { sender: {} },
    );
    await handlers['annotation.activate'](
      { type: 'annotation.activate', requestId: '12', id: fixedAnnotationId },
      { sender: {} },
    );

    expect(serviceMocks.list).toHaveBeenCalledWith(fixedDocumentId, {});
    expect(serviceMocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ url: documentRef.url, title: documentRef.title }),
    );
    expect(serviceMocks.update).toHaveBeenCalledWith(fixedAnnotationId, { note: 'n' });
    expect(serviceMocks.softDelete).toHaveBeenCalledWith(fixedAnnotationId);
    expect(serviceMocks.bulkDelete).toHaveBeenCalledWith([fixedAnnotationId]);
    expect(serviceMocks.restore).toHaveBeenCalledWith(fixedAnnotationId);
    expect(serviceMocks.search).toHaveBeenCalledWith('text', undefined);
    expect(serviceMocks.setTags).toHaveBeenCalledWith(fixedAnnotationId, [fixedTagId]);
    expect(serviceMocks.bulkImport).toHaveBeenCalledWith([annotation]);
    expect(serviceMocks.bulkSetColor).toHaveBeenCalledWith([fixedAnnotationId], 'blue');
    expect(serviceMocks.bulkSetTags).toHaveBeenCalledWith([fixedAnnotationId], [fixedTagId]);
    expect(serviceMocks.setFavorite).toHaveBeenCalledWith(fixedAnnotationId, true);
    expect(serviceMocks.bulkSetFavorite).toHaveBeenCalledWith([fixedAnnotationId], false);
    expect(serviceMocks.export).toHaveBeenCalledWith([fixedAnnotationId], 'markdown');
  });

  it('returns setFavorite annotation responses', async () => {
    /** @requirement FR-062 */
    const { handlers } = createHarness();

    await expect(
      handlers['annotations.setFavorite'](
        {
          type: 'annotations.setFavorite',
          requestId: 'favorite',
          id: fixedAnnotationId,
          value: true,
        },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ type: 'annotations.setFavorite', annotation: { favorite: false } });
  });

  it('returns bulkSetFavorite annotation responses', async () => {
    /** @requirement FR-062 */
    const { handlers } = createHarness();

    await expect(
      handlers['annotations.bulkSetFavorite'](
        {
          type: 'annotations.bulkSetFavorite',
          requestId: 'favorite-bulk',
          ids: [fixedAnnotationId],
          value: false,
        },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ type: 'annotations.bulkSetFavorite', annotations: [annotation] });
  });

  it('routes repository and meta requests', async () => {
    /** @requirement FR-020 FR-049 FR-132 */
    const { handlers, documentMocks, tagMocks, metaMocks } = createHarness();

    await expect(
      handlers['tags.list']({ type: 'tags.list', requestId: '1' }, { sender: {} }),
    ).resolves.toMatchObject({ tags: [tag] });
    await handlers['tags.upsert']({ type: 'tags.upsert', requestId: '2', tag }, { sender: {} });
    await expect(
      handlers['documents.list']({ type: 'documents.list', requestId: '3' }, { sender: {} }),
    ).resolves.toMatchObject({ documents: [documentRef] });
    await handlers['documents.upsert'](
      { type: 'documents.upsert', requestId: '4', ref: documentRef },
      { sender: {} },
    );
    await expect(
      handlers['meta.get']({ type: 'meta.get', requestId: '5' }, { sender: {} }),
    ).resolves.toMatchObject({ syncIntervalMinutes: 5, defaultColor: 'yellow' });
    await handlers['sync.now']({ type: 'sync.now', requestId: '6' }, { sender: {} });
    await expect(
      handlers['sync.runNow'](
        { type: 'sync.runNow', requestId: '6-sync', reason: 'manual' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ result: { pushed: 1 } });
    await expect(
      handlers['events.emit'](
        {
          type: 'events.emit',
          requestId: '6-event',
          event: {
            type: 'highlight.activated',
            id: fixedAnnotationId,
            clientX: 1,
            clientY: 2,
            targetRect: { x: 3, y: 4, width: 5, height: 6 },
          },
        },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      handlers.ping({ type: 'ping', requestId: '7' }, { sender: {} }),
    ).resolves.toMatchObject({ ok: true, version: 'test-version' });

    expect(tagMocks.upsert).toHaveBeenCalledWith(tag);
    expect(documentMocks.upsertByUrl).toHaveBeenCalledWith(documentRef.url, documentRef.title);
    expect(metaMocks.setLastSyncedAt).toHaveBeenCalledTimes(1);
  });

  it('handles alternate annotation list/create paths and sync placeholders', async () => {
    /** @requirement FR-023 FR-034 FR-132 */
    const { handlers, serviceMocks, documentMocks, tagMocks } = createHarness();

    await handlers['annotations.list'](
      { type: 'annotations.list', requestId: '1', url: documentRef.url, includeDeleted: true },
      { sender: {} },
    );
    await handlers['annotations.list'](
      { type: 'annotations.list', requestId: '1b', allDocuments: true },
      { sender: {} },
    );
    await handlers['annotations.create'](
      {
        type: 'annotations.create',
        requestId: '2',
        input: {
          documentId: fixedDocumentId,
          selectedText: annotation.selectedText,
          anchors: annotation.anchors,
        },
      },
      { sender: {} },
    );
    await expect(
      handlers['sync.export']({ type: 'sync.export', requestId: '3' }, { sender: {} }),
    ).resolves.toMatchObject({ envelope: { documents: [documentRef], tags: [tag] } });
    await expect(
      handlers['sync.import'](
        { type: 'sync.import', requestId: '4', envelope: syncEnvelopeForImport },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ imported: 1, conflicts: [] });

    expect(serviceMocks.listByUrl).toHaveBeenCalledWith(documentRef.url, { includeDeleted: true });
    expect(serviceMocks.listAll).toHaveBeenCalledWith({});
    expect(documentMocks.get).toHaveBeenCalledWith(fixedDocumentId);
    expect(tagMocks.upsert).toHaveBeenCalledWith(tag);
    expect(documentMocks.upsertByUrl).toHaveBeenCalledWith(documentRef.url, documentRef.title);
  });

  it('routes side panel and selection utility requests', async () => {
    /** @requirement FR-023 FR-025 A11Y-001 */
    const { handlers, browserApiMocks } = createHarness();
    await expect(
      handlers['sidepanel.toggle'](
        { type: 'sidepanel.toggle', requestId: 'side' },
        { sender: { tab: tabSender(7, 9) } },
      ),
    ).resolves.toMatchObject({ open: true });
    await expect(
      handlers['sidepanel.openWithFocus'](
        { type: 'sidepanel.openWithFocus', requestId: 'focus' },
        { sender: { tab: tabSender(7, 9) } },
      ),
    ).resolves.toMatchObject({ open: true });
    await expect(
      handlers['selection.probe']({ type: 'selection.probe', requestId: 'probe' }, { sender: {} }),
    ).resolves.toMatchObject({ hasSelection: true, snippet: 'chosen text' });
    await expect(
      handlers['selection.annotate'](
        { type: 'selection.annotate', requestId: 'annotate' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ ok: true });

    expect(browserApiMocks.sidePanelOpen).toHaveBeenCalledWith({ tabId: 7 });
    expect(browserApiMocks.sessionSet).toHaveBeenCalledTimes(1);
    expect(browserApiMocks.tabsSendMessage).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ kind: 'annotaur:selection-probe' }),
    );
  });

  it('routes WebDAV tests and clear-all requests', async () => {
    /** @requirement FR-021 FR-034 FR-066 */
    const { handlers, webdavTest, clearAllData } = createHarness();
    await expect(
      handlers['webdav.test'](
        {
          type: 'webdav.test',
          requestId: 'webdav',
          credentials: { url: 'https://dav.example', username: 'd', password: 'secret' },
        },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ ok: true, latencyMs: 12 });
    await expect(
      handlers['data.clearAll']({ type: 'data.clearAll', requestId: 'clear' }, { sender: {} }),
    ).resolves.toMatchObject({ deleted: { annotations: 2, documents: 1, settings: 1 } });
    expect(webdavTest).toHaveBeenCalledWith({
      url: 'https://dav.example',
      username: 'd',
      password: 'secret',
    });
    expect(clearAllData).toHaveBeenCalledTimes(1);
  });

  it('routes history requests to the HistoryEngine', async () => {
    /** @requirement FR-123 FR-124 FR-131 FR-049 */
    const { handlers, historyEngine } = createHarness();
    await expect(
      handlers['history.undo']({ type: 'history.undo', requestId: 'undo' }, { sender: {} }),
    ).resolves.toMatchObject({ ok: true, description: 'Edit annotation' });
    await expect(
      handlers['history.redo']({ type: 'history.redo', requestId: 'redo' }, { sender: {} }),
    ).resolves.toMatchObject({ ok: false, reason: 'empty' });
    await expect(
      handlers['history.clear'](
        { type: 'history.clear', requestId: 'clear-history' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      handlers['history.getState'](
        { type: 'history.getState', requestId: 'state' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ snapshot: { canUndo: true, depth: 1 } });

    expect(historyEngine.clear).toHaveBeenCalledTimes(1);
  });

  it('lists conflicts through the conflict resolver', async () => {
    /** @requirement FR-101 FR-102 */
    const { handlers, conflictResolver } = createHarness();
    await expect(
      handlers['conflicts.list'](
        { type: 'conflicts.list', requestId: 'conflicts' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({
      conflicts: [expect.objectContaining({ resourceId: fixedAnnotationId })],
    });
    expect(conflictResolver.listConflictViews).toHaveBeenCalledTimes(1);
  });

  it('resolves keep-local conflicts through the resolver', async () => {
    /** @requirement FR-103 FR-108 */
    const { handlers, conflictResolver } = createHarness();
    await expect(
      handlers['conflicts.resolve'](
        {
          type: 'conflicts.resolve',
          requestId: 'resolve',
          id: fixedAnnotationId,
          resolution: 'keep-local',
        },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ outcome: { ok: true } });
    expect(conflictResolver.resolveKeepLocal).toHaveBeenCalledWith(fixedAnnotationId);
  });

  it('resolves keep-remote conflicts through the resolver', async () => {
    /** @requirement FR-104 */
    const { handlers, conflictResolver } = createHarness();
    await handlers['conflicts.resolve'](
      {
        type: 'conflicts.resolve',
        requestId: 'resolve',
        id: fixedAnnotationId,
        resolution: 'keep-remote',
      },
      { sender: {} },
    );
    expect(conflictResolver.resolveKeepRemote).toHaveBeenCalledWith(fixedAnnotationId);
  });

  it('resolves merge conflicts with merged payload', async () => {
    /** @requirement FR-105 */
    const { handlers, conflictResolver } = createHarness();
    await handlers['conflicts.resolve'](
      {
        type: 'conflicts.resolve',
        requestId: 'resolve',
        id: fixedAnnotationId,
        resolution: 'merge',
        mergedPayload: { note: 'merged' },
      },
      { sender: {} },
    );
    expect(conflictResolver.resolveMerge).toHaveBeenCalledWith(fixedAnnotationId, {
      note: 'merged',
    });
  });

  it('resolves conflict batches through the resolver', async () => {
    /** @requirement FR-106 */
    const { handlers, conflictResolver } = createHarness();
    await expect(
      handlers['conflicts.resolveBatch'](
        {
          type: 'conflicts.resolveBatch',
          requestId: 'batch',
          ids: [fixedAnnotationId],
          resolution: 'keep-local',
        },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ result: { resolved: [fixedAnnotationId] } });
    expect(conflictResolver.resolveBatch).toHaveBeenCalledWith([fixedAnnotationId], 'keep-local');
  });

  it('returns empty conflict responses when resolver is absent', async () => {
    /** @requirement FR-101 */
    const { service, documents, tags, meta } = createHarness();
    const handlers = wireMessagingHandlers(service, { documents, tags, meta });
    await expect(
      handlers['conflicts.list'](
        { type: 'conflicts.list', requestId: 'conflicts' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ conflicts: [] });
  });

  it('routes recovery snapshot creation to the recovery service', async () => {
    /** @requirement FR-176 */
    const { handlers, recoveryService } = createHarness();
    await expect(
      handlers['recovery.snapshotNow'](
        { type: 'recovery.snapshotNow', requestId: 'snapshot', reason: 'manual' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ snapshot: { reason: 'manual' } });
    expect(recoveryService.snapshotNow).toHaveBeenCalledWith('manual');
  });

  it('routes recovery list to the recovery service', async () => {
    /** @requirement FR-177 */
    const { handlers, recoveryService } = createHarness();
    await expect(
      handlers['recovery.list']({ type: 'recovery.list', requestId: 'list' }, { sender: {} }),
    ).resolves.toMatchObject({ snapshots: [expect.objectContaining({ id: 'rec_test' })] });
    expect(recoveryService.list).toHaveBeenCalledTimes(1);
  });

  it('routes recovery delete to the recovery service', async () => {
    /** @requirement FR-177 */
    const { handlers, recoveryService } = createHarness();
    await expect(
      handlers['recovery.delete'](
        { type: 'recovery.delete', requestId: 'delete', id: 'rec_test' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ ok: true });
    expect(recoveryService.delete).toHaveBeenCalledWith('rec_test');
  });

  it('routes recovery restore mode to the recovery service', async () => {
    /** @requirement FR-177 */
    const { handlers, recoveryService } = createHarness();
    await expect(
      handlers['recovery.restore'](
        { type: 'recovery.restore', requestId: 'restore', id: 'rec_test', mode: 'replace' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ restored: 1 });
    expect(recoveryService.restore).toHaveBeenCalledWith('rec_test', 'replace');
  });

  it('returns inert recovery responses when service is absent', async () => {
    /** @requirement FR-176 FR-177 */
    const { service, documents, tags, meta } = createHarness();
    const handlers = wireMessagingHandlers(service, { documents, tags, meta });
    await expect(
      handlers['recovery.list']({ type: 'recovery.list', requestId: 'list' }, { sender: {} }),
    ).resolves.toMatchObject({ snapshots: [] });
    await expect(
      handlers['recovery.restore'](
        { type: 'recovery.restore', requestId: 'restore', id: 'missing', mode: 'merge' },
        { sender: {} },
      ),
    ).resolves.toMatchObject({ restored: 0 });
  });
});

const syncEnvelopeForImport = {
  schemaVersion: 1,
  exportedAt: fixedIso,
  device: { id: 'device', label: 'Device' },
  documents: [documentRef],
  annotations: [annotation],
  tags: [tag],
} as const;

const createHarness = () => {
  const serviceMocks = {
    list: vi.fn(async () => [annotation]),
    listAll: vi.fn(async () => [annotation]),
    listByUrl: vi.fn(async () => [annotation]),
    create: vi.fn(async () => annotation),
    update: vi.fn(async () => annotation),
    softDelete: vi.fn(async () => annotation),
    bulkDelete: vi.fn(async () => [annotation]),
    restore: vi.fn(async () => annotation),
    bulkSetColor: vi.fn(async () => [annotation]),
    bulkSetTags: vi.fn(async () => [annotation]),
    setFavorite: vi.fn(async () => annotation),
    bulkSetFavorite: vi.fn(async () => [annotation]),
    export: vi.fn(async () => 'exported'),
    search: vi.fn(async () => [annotation]),
    setTags: vi.fn(async () => annotation),
    bulkImport: vi.fn(async (annotations: readonly unknown[]) => ({
      imported: annotations.length,
    })),
  };
  const service = bridgeType<AnnotationsService>(serviceMocks);
  const documentMocks = {
    get: vi.fn(async () => documentRef),
    listAll: vi.fn(async () => [documentRef]),
    upsertByUrl: vi.fn(async () => documentRef),
  };
  const documents = bridgeType<DocumentsRepository>(documentMocks);
  const tagMocks = {
    list: vi.fn(async () => [tag]),
    upsert: vi.fn(async () => tag),
  };
  const tags = bridgeType<TagsRepository>(tagMocks);
  const metaMocks = {
    getSyncIntervalMinutes: vi.fn(async () => 5),
    getDefaultColor: vi.fn(async () => 'yellow' as const),
    getSchemaVersion: vi.fn(async () => 1),
    getLastSyncedAt: vi.fn(async () => fixedIso),
    setLastSyncedAt: vi.fn(async () => undefined),
    getDeviceId: vi.fn(async () => 'device'),
  };
  const meta = bridgeType<MetaRepository>(metaMocks);
  const browserApiMocks = {
    sidePanelOpen: vi.fn(async () => undefined),
    sessionSet: vi.fn(async () => undefined),
    tabsQuery: vi.fn(async () => [{ id: 11, windowId: 3 }]),
    tabsSendMessage: vi
      .fn()
      .mockResolvedValueOnce({ hasSelection: true, snippet: 'chosen text' })
      .mockResolvedValueOnce({ ok: true, annotation }),
  };
  const webdavTest = vi.fn(async () => ({ ok: true, latencyMs: 12 }));
  const clearAllData = vi.fn(async () => ({ annotations: 2, documents: 1, settings: 1 }));
  const syncEngine = {
    runOnce: vi.fn(async () => ({
      pushed: 1,
      pulled: 0,
      deletedRemote: 0,
      deletedLocal: 0,
      conflicts: [],
      errors: [],
    })),
  };
  const historyEngine = {
    undo: vi.fn(async () => ({
      outcome: { ok: true as const, affectedIds: [fixedAnnotationId] },
      description: 'Edit annotation',
    })),
    redo: vi.fn(async () => ({
      outcome: { ok: false as const, reason: 'empty' as const },
      description: 'Nothing to redo',
    })),
    clear: vi.fn(),
    getStateSnapshot: vi.fn(() => ({
      canUndo: true,
      canRedo: false,
      undoDescription: 'Edit annotation',
      depth: 1,
      redoDepth: 0,
    })),
  };
  const conflictView = {
    resourceKind: 'annotation' as const,
    resourceId: fixedAnnotationId,
    localChecksum: 'local',
    remoteChecksum: 'remote',
    remoteETag: 'e-remote',
    detectedAt: 1,
    localUpdatedAt: 2,
    remoteUpdatedAt: 3,
    localSnapshot: annotation,
    remoteSnapshot: { ...annotation, note: 'remote' },
    metadata: {
      id: fixedAnnotationId,
      kind: 'annotation' as const,
      remotePath: 'annotaur/annotations/ann_test.json',
      localUpdatedAt: 2,
      dirty: true,
    },
  };
  const conflictResolver = {
    listConflictViews: vi.fn(async () => [conflictView]),
    resolveKeepLocal: vi.fn(async () => ({ ok: true as const, resolvedAt: 4 })),
    resolveKeepRemote: vi.fn(async () => ({ ok: true as const, resolvedAt: 5 })),
    resolveMerge: vi.fn(async () => ({ ok: true as const, resolvedAt: 6 })),
    resolveBatch: vi.fn(async (ids: readonly string[]) => ({ resolved: ids, failed: [] })),
  };
  const recoverySnapshot = {
    id: 'rec_test',
    createdAt: 1,
    reason: 'manual' as const,
    annotations: [annotation],
    documents: [documentRef],
    tags: [tag],
    sizeBytes: 100,
  };
  const recoveryService = {
    snapshotNow: vi.fn(async () => recoverySnapshot),
    list: vi.fn(async () => [recoverySnapshot]),
    delete: vi.fn(async () => ({ ok: true })),
    restore: vi.fn(async () => ({ restored: 1 })),
  };

  return {
    service,
    serviceMocks,
    documents,
    documentMocks,
    tags,
    tagMocks,
    meta,
    metaMocks,
    browserApiMocks,
    webdavTest,
    clearAllData,
    historyEngine,
    conflictResolver,
    recoveryService,
    handlers: wireMessagingHandlers(service, {
      documents,
      tags,
      meta,
      version: 'test-version',
      broadcastBackgroundEvent: vi.fn(async () => undefined),
      browserApi: {
        runtime: {
          onInstalled: { addListener: vi.fn() },
          onStartup: { addListener: vi.fn() },
          sendMessage: vi.fn(async () => undefined),
        },
        tabs: {
          query: browserApiMocks.tabsQuery,
          sendMessage: browserApiMocks.tabsSendMessage,
        },
        commands: { onCommand: { addListener: vi.fn() } },
        contextMenus: { create: vi.fn(), removeAll: vi.fn(), onClicked: { addListener: vi.fn() } },
        alarms: {
          clear: vi.fn(async () => true),
          create: vi.fn(),
          onAlarm: { addListener: vi.fn() },
        },
        sidePanel: { open: browserApiMocks.sidePanelOpen },
        storage: { session: { set: browserApiMocks.sessionSet } },
      },
      webdav: { testConnection: webdavTest },
      clearAllData,
      syncEngine,
      conflictResolver,
      historyEngine,
      recoveryService,
    }),
  };
};

const tabSender = (id: number, windowId: number) => ({
  id,
  windowId,
  index: 0,
  highlighted: false,
  active: true,
  pinned: false,
  incognito: false,
});

const bridgeType = <Target>(value: object): Target => value as never;
