import { nowIso, type Annotation, type SyncEnvelope } from '@shared/index.js';
import type { BackgroundEvent } from '@shared/messages.js';

import type { AnnotationsService } from '@/core/annotations/index.js';
import type { DocumentsRepository, MetaRepository, TagsRepository } from '@/storage/index.js';
import type { HandlerMap } from '@/messaging/server.js';
import type { SyncEngine } from '@/sync/engine/index.js';
import type { ConflictResolver } from '@/sync/conflicts/index.js';
import type { HistoryEngine } from '@/history/index.js';
import type { RecoveryService } from '@/sync/recovery/index.js';
import {
  createWebDavAdapter,
  type WebDavAdapter,
  type WebDavCredentials,
} from '@/sync/webdav/index.js';
import type { BrowserApi } from './browser-api.js';

export interface MessagingBridgeDeps {
  readonly documents: DocumentsRepository;
  readonly tags: TagsRepository;
  readonly meta: MetaRepository;
  readonly version?: string;
  readonly broadcastBackgroundEvent?: (event: BackgroundEvent) => Promise<void>;
  readonly browserApi?: BrowserApi;
  readonly webdav?: Pick<WebDavAdapter, 'testConnection'>;
  readonly syncEngine?: Pick<SyncEngine, 'runOnce'>;
  readonly conflictResolver?: Pick<
    ConflictResolver,
    'listConflictViews' | 'resolveKeepLocal' | 'resolveKeepRemote' | 'resolveMerge' | 'resolveBatch'
  >;
  readonly historyEngine?: Pick<HistoryEngine, 'undo' | 'redo' | 'clear' | 'getStateSnapshot'>;
  readonly recoveryService?: Pick<RecoveryService, 'snapshotNow' | 'list' | 'delete' | 'restore'>;
  readonly clearAllData?: () => Promise<{
    readonly annotations: number;
    readonly documents: number;
    readonly settings: number;
  }>;
}

let sidePanelOpen = false;

export const wireMessagingHandlers = (
  service: AnnotationsService,
  deps: MessagingBridgeDeps,
): HandlerMap => ({
  'annotations.list': async (req) => {
    const opts = req.includeDeleted === undefined ? {} : { includeDeleted: req.includeDeleted };
    const annotations =
      req.allDocuments === true
        ? await service.listAll(opts)
        : req.url !== undefined
          ? await service.listByUrl(req.url, opts)
          : await service.list(requireDocumentId(req.documentId), opts);
    return { type: 'annotations.list', requestId: req.requestId, annotations };
  },
  'annotations.create': async (req) => {
    const target = await resolveCreateTarget(req.input, deps.documents);
    const annotation = await service.create({ ...req.input, url: target.url, title: target.title });
    return { type: 'annotations.create', requestId: req.requestId, annotation };
  },
  'annotations.update': async (req) => ({
    type: 'annotations.update',
    requestId: req.requestId,
    annotation: await service.update(req.id, req.patch),
  }),
  'annotations.delete': async (req) => ({
    type: 'annotations.delete',
    requestId: req.requestId,
    annotation: await service.softDelete(req.id),
  }),
  'annotations.bulkDelete': async (req) => ({
    type: 'annotations.bulkDelete',
    requestId: req.requestId,
    annotations: await service.bulkDelete(req.ids),
  }),
  'annotations.restore': async (req) => ({
    type: 'annotations.restore',
    requestId: req.requestId,
    annotation: await service.restore(req.id),
  }),
  'annotations.bulkSetColor': async (req) => ({
    type: 'annotations.bulkSetColor',
    requestId: req.requestId,
    annotations: await service.bulkSetColor(req.ids, req.color),
  }),
  'annotations.bulkSetTags': async (req) => ({
    type: 'annotations.bulkSetTags',
    requestId: req.requestId,
    annotations: await service.bulkSetTags(req.ids, req.tagIds),
  }),
  'annotations.setFavorite': async (req) => ({
    type: 'annotations.setFavorite',
    requestId: req.requestId,
    annotation: await service.setFavorite(req.id, req.value),
  }),
  'annotations.bulkSetFavorite': async (req) => ({
    type: 'annotations.bulkSetFavorite',
    requestId: req.requestId,
    annotations: await service.bulkSetFavorite(req.ids, req.value),
  }),
  'annotations.export': async (req) => ({
    type: 'annotations.export',
    requestId: req.requestId,
    content: await service.export(req.ids, req.format),
    mimeType: req.format === 'json' ? 'application/json' : 'text/markdown',
  }),
  'annotation.activate': async (req) => {
    const broadcast =
      deps.broadcastBackgroundEvent ??
      (await import('@/messaging/server.js')).broadcastBackgroundEvent;
    await broadcast({
      type: 'highlight.activated',
      id: req.id,
      clientX: 0,
      clientY: 0,
      targetRect: { x: 0, y: 0, width: 0, height: 0 },
    });
    return { type: 'annotation.activate', requestId: req.requestId, ok: true };
  },
  'annotations.search': async (req) => ({
    type: 'annotations.search',
    requestId: req.requestId,
    results: await service.search(req.query, req.filters),
  }),
  'annotations.setTags': async (req) => ({
    type: 'annotations.setTags',
    requestId: req.requestId,
    annotation: await service.setTags(req.id, req.tagIds),
  }),
  'annotations.bulkImport': async (req) => ({
    type: 'annotations.bulkImport',
    requestId: req.requestId,
    imported: (await service.bulkImport(req.annotations)).imported,
  }),
  'sidepanel.toggle': async (req, ctx) => {
    sidePanelOpen = !sidePanelOpen;
    await openSidePanel(
      deps.browserApi,
      ctx.sender.tab?.id,
      ctx.sender.tab?.windowId,
      sidePanelOpen,
    );
    return { type: 'sidepanel.toggle', requestId: req.requestId, open: sidePanelOpen };
  },
  'sidepanel.openWithFocus': async (req, ctx) => {
    sidePanelOpen = true;
    await deps.browserApi?.storage?.session?.set({
      'annotaur:sidepanel:focusSearch': { value: true, expiresAt: Date.now() + 5_000 },
    });
    await openSidePanel(deps.browserApi, ctx.sender.tab?.id, ctx.sender.tab?.windowId, true);
    return { type: 'sidepanel.openWithFocus', requestId: req.requestId, open: true };
  },
  'selection.probe': async (req, ctx) => {
    const result = await sendToActiveTab(deps.browserApi, ctx.sender.tab?.id, {
      kind: 'annotaur:selection-probe',
    });
    const payload = selectionProbeResult(result);
    return { type: 'selection.probe', requestId: req.requestId, ...payload };
  },
  'selection.annotate': async (req, ctx) => {
    const result = await sendToActiveTab(deps.browserApi, ctx.sender.tab?.id, {
      kind: 'annotaur:create-from-selection',
    });
    return {
      type: 'selection.annotate',
      requestId: req.requestId,
      ...selectionAnnotateResult(result),
    };
  },
  'webdav.test': async (req) => ({
    type: 'webdav.test',
    requestId: req.requestId,
    ...(await testWebDav(deps.webdav ?? createWebDavAdapter(), req.credentials)),
  }),
  'data.clearAll': async (req) => {
    const deleted =
      deps.clearAllData === undefined
        ? { annotations: 0, documents: 0, settings: 0 }
        : await deps.clearAllData();
    return { type: 'data.clearAll', requestId: req.requestId, deleted };
  },
  'tags.list': async (req) => ({
    type: 'tags.list',
    requestId: req.requestId,
    tags: await deps.tags.list(),
  }),
  'tags.upsert': async (req) => ({
    type: 'tags.upsert',
    requestId: req.requestId,
    tag: await deps.tags.upsert(req.tag),
  }),
  'documents.list': async (req) => ({
    type: 'documents.list',
    requestId: req.requestId,
    documents: await deps.documents.listAll(),
  }),
  'documents.upsert': async (req) => ({
    type: 'documents.upsert',
    requestId: req.requestId,
    document: await deps.documents.upsertByUrl(req.ref.url, req.ref.title),
  }),
  'meta.get': async (req) => ({
    type: 'meta.get',
    requestId: req.requestId,
    syncIntervalMinutes: (await deps.meta.getSyncIntervalMinutes()) ?? 5,
    defaultColor: (await deps.meta.getDefaultColor()) ?? 'yellow',
    schemaVersion: await deps.meta.getSchemaVersion(),
    lastSyncedAt: await deps.meta.getLastSyncedAt(),
  }),
  'events.emit': async (req) => {
    const broadcast =
      deps.broadcastBackgroundEvent ??
      (await import('@/messaging/server.js')).broadcastBackgroundEvent;
    await broadcast(req.event);
    return { type: 'events.emit', requestId: req.requestId, ok: true };
  },
  'sync.export': async (req) => ({
    type: 'sync.export',
    requestId: req.requestId,
    envelope: await buildSyncEnvelope(deps),
  }),
  'sync.import': async (req) => {
    for (const tag of req.envelope.tags) {
      await deps.tags.upsert(tag);
    }
    for (const document of req.envelope.documents) {
      await deps.documents.upsertByUrl(document.url, document.title);
    }
    const imported = (await service.bulkImport(req.envelope.annotations)).imported;
    return { type: 'sync.import', requestId: req.requestId, imported, conflicts: [] };
  },
  'sync.now': async (req) => {
    const lastSyncedAt = nowIso();
    await deps.meta.setLastSyncedAt(lastSyncedAt);
    return { type: 'sync.now', requestId: req.requestId, ok: true, lastSyncedAt };
  },
  'sync.runNow': async (req) => ({
    type: 'sync.runNow',
    requestId: req.requestId,
    result:
      deps.syncEngine === undefined
        ? { pushed: 0, pulled: 0, deletedRemote: 0, deletedLocal: 0, conflicts: [], errors: [] }
        : await deps.syncEngine.runOnce(req.reason ?? 'manual'),
  }),
  'conflicts.list': async (req) => ({
    type: 'conflicts.list',
    requestId: req.requestId,
    conflicts:
      deps.conflictResolver === undefined ? [] : await deps.conflictResolver.listConflictViews(),
  }),
  'conflicts.resolve': async (req) => ({
    type: 'conflicts.resolve',
    requestId: req.requestId,
    outcome:
      deps.conflictResolver === undefined
        ? { ok: false, reason: 'not-found', details: 'Conflict resolver is unavailable' }
        : req.resolution === 'keep-local'
          ? await deps.conflictResolver.resolveKeepLocal(req.id)
          : req.resolution === 'keep-remote'
            ? await deps.conflictResolver.resolveKeepRemote(req.id)
            : await deps.conflictResolver.resolveMerge(req.id, req.mergedPayload ?? {}),
  }),
  'conflicts.resolveBatch': async (req) => ({
    type: 'conflicts.resolveBatch',
    requestId: req.requestId,
    result:
      deps.conflictResolver === undefined
        ? { resolved: [], failed: req.ids.map((id) => ({ id, reason: 'not-found' as const })) }
        : await deps.conflictResolver.resolveBatch(req.ids, req.resolution),
  }),
  'recovery.snapshotNow': async (req) => ({
    type: 'recovery.snapshotNow',
    requestId: req.requestId,
    snapshot:
      deps.recoveryService === undefined
        ? emptyRecoverySnapshot()
        : await deps.recoveryService.snapshotNow(req.reason),
  }),
  'recovery.list': async (req) => ({
    type: 'recovery.list',
    requestId: req.requestId,
    snapshots: deps.recoveryService === undefined ? [] : await deps.recoveryService.list(),
  }),
  'recovery.delete': async (req) => ({
    type: 'recovery.delete',
    requestId: req.requestId,
    ok: deps.recoveryService === undefined ? false : (await deps.recoveryService.delete(req.id)).ok,
  }),
  'recovery.restore': async (req) => ({
    type: 'recovery.restore',
    requestId: req.requestId,
    restored:
      deps.recoveryService === undefined
        ? 0
        : (await deps.recoveryService.restore(req.id, req.mode)).restored,
  }),
  'history.undo': async (req) => {
    const result = await deps.historyEngine?.undo();
    const outcome = result?.outcome ?? { ok: false as const, reason: 'empty' as const };
    return {
      type: 'history.undo',
      requestId: req.requestId,
      ok: outcome.ok,
      ...(outcome.ok ? {} : { reason: outcome.reason }),
      ...(result?.description === undefined ? {} : { description: result.description }),
    };
  },
  'history.redo': async (req) => {
    const result = await deps.historyEngine?.redo();
    const outcome = result?.outcome ?? { ok: false as const, reason: 'empty' as const };
    return {
      type: 'history.redo',
      requestId: req.requestId,
      ok: outcome.ok,
      ...(outcome.ok ? {} : { reason: outcome.reason }),
      ...(result?.description === undefined ? {} : { description: result.description }),
    };
  },
  'history.clear': async (req) => {
    await Promise.resolve();
    deps.historyEngine?.clear();
    return { type: 'history.clear', requestId: req.requestId, ok: true };
  },
  'history.getState': async (req) => {
    await Promise.resolve();
    return {
      type: 'history.getState',
      requestId: req.requestId,
      snapshot: deps.historyEngine?.getStateSnapshot() ?? {
        canUndo: false,
        canRedo: false,
        depth: 0,
        redoDepth: 0,
      },
    };
  },
  ping: (req) =>
    Promise.resolve({
      type: 'ping',
      requestId: req.requestId,
      ok: true,
      version: deps.version ?? '0.1.0',
    }),
});

const testWebDav = async (
  adapter: Pick<WebDavAdapter, 'testConnection'>,
  credentials: WebDavCredentials,
) => {
  const result = await adapter.testConnection(credentials);
  return {
    ok: result.ok,
    latencyMs: result.latencyMs,
    ...(result.error === undefined ? {} : { error: result.error.message }),
  };
};

type CreateTargetInput = {
  readonly documentId?: Parameters<AnnotationsService['list']>[0];
  readonly url?: string;
  readonly title?: string;
};

const resolveCreateTarget = async (input: CreateTargetInput, documents: DocumentsRepository) => {
  if (input.url !== undefined && input.title !== undefined) {
    return { url: input.url, title: input.title };
  }
  const document = await documents.get(requireDocumentId(input.documentId));
  if (document === null) {
    throw new Error(
      'annotations.create requires url/title when the document does not already exist',
    );
  }
  return { url: document.url, title: document.title };
};

const requireDocumentId = <DocumentId>(documentId: DocumentId | undefined): DocumentId => {
  if (documentId === undefined) {
    throw new Error('annotations.list requires documentId or url');
  }
  return documentId;
};

const openSidePanel = async (
  api: BrowserApi | undefined,
  tabId: number | undefined,
  windowId: number | undefined,
  shouldOpen: boolean,
): Promise<void> => {
  if (api === undefined || !shouldOpen) return;
  if (api.sidePanel !== undefined) {
    await api.sidePanel.open(
      tabId === undefined ? (windowId === undefined ? {} : { windowId }) : { tabId },
    );
    return;
  }
  await api.sidebarAction?.toggle();
};

const sendToActiveTab = async (
  api: BrowserApi | undefined,
  senderTabId: number | undefined,
  message: unknown,
): Promise<unknown> => {
  if (api === undefined) return undefined;
  const tabId = senderTabId ?? (await api.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (tabId === undefined) return undefined;
  try {
    return await api.tabs.sendMessage(tabId, message);
  } catch {
    return undefined;
  }
};

const selectionProbeResult = (
  value: unknown,
): { readonly hasSelection: boolean; readonly snippet?: string } => {
  if (isRecord(value) && typeof value.hasSelection === 'boolean') {
    return typeof value.snippet === 'string'
      ? { hasSelection: value.hasSelection, snippet: value.snippet }
      : { hasSelection: value.hasSelection };
  }
  return { hasSelection: false };
};

const selectionAnnotateResult = (
  value: unknown,
): { readonly ok: boolean; readonly annotation?: Annotation } => {
  if (isRecord(value) && typeof value.ok === 'boolean') {
    return isAnnotationLike(value.annotation)
      ? { ok: value.ok, annotation: value.annotation }
      : { ok: value.ok };
  }
  return { ok: false };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isAnnotationLike = (value: unknown): value is Annotation =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.documentId === 'string' &&
  (value.kind === 'highlight' || value.kind === 'note') &&
  typeof value.selectedText === 'string';

const emptyRecoverySnapshot = () => ({
  id: '',
  createdAt: 0,
  reason: 'manual' as const,
  annotations: [],
  documents: [],
  tags: [],
  sizeBytes: 0,
});

const buildSyncEnvelope = async (deps: MessagingBridgeDeps): Promise<SyncEnvelope> => ({
  schemaVersion: 1,
  exportedAt: nowIso(),
  device: { id: await deps.meta.getDeviceId(), label: 'Annotaur' },
  documents: await deps.documents.listAll(),
  annotations: await collectAllAnnotations(deps.documents, async (documentId) =>
    deps.documents.get(documentId).then(() => []),
  ),
  tags: await deps.tags.list(),
});

// Wave 1.5 has no sync service yet. Export includes documents/tags; annotations are exported by Wave 4.
const collectAllAnnotations = (
  _documents: DocumentsRepository,
  _list: (documentId: Annotation['documentId']) => Promise<Annotation[]>,
): Promise<Annotation[]> => Promise.resolve([]);
