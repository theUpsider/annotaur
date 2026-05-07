import { BroadcastAnnotationEventEmitter, AnnotationsService } from '@/core/annotations/index.js';
import { createHistoryEngine, type HistoryEngine } from '@/history/index.js';
import { registerBackgroundHandlers } from '@/messaging/server.js';
import {
  AnnotationsRepository,
  DocumentsRepository,
  MetaRepository,
  openDb,
  TagsRepository,
} from '@/storage/index.js';
import { STORES } from '@/storage/schema.js';
import { createSyncEngine, type SyncEngine } from '@/sync/engine/index.js';
import { ConflictResolver } from '@/sync/conflicts/index.js';
import { IndexedDbSyncMetadataRepository } from '@/sync/engine/state/sync-metadata.js';
import { RecoveryService } from '@/sync/recovery/index.js';
import { createWebDavAdapter } from '@/sync/webdav/index.js';
import { parseSettingsValue, SETTINGS_KEY } from '@/ui/options/data/settings-store.js';

import { installAlarmHandlers } from './alarms.js';
import { type BrowserApi, globalBrowserApi } from './browser-api.js';
import { installCommandHandlers } from './commands.js';
import { installContextMenu } from './context-menu.js';
import { installLifecycleHooks, registerAlarms, seedDefaults } from './lifecycle.js';
import { wireMessagingHandlers } from './messaging-bridge.js';

export interface BootstrapState {
  readonly bootstrapped: boolean;
  readonly unregisterMessaging?: () => void;
  readonly syncEngine?: SyncEngine;
  readonly historyEngine?: HistoryEngine;
}

let state: BootstrapState = { bootstrapped: false };

export const bootstrap = async (api: BrowserApi = globalBrowserApi()): Promise<void> => {
  const db = await openDb();
  const annotations = new AnnotationsRepository(db);
  const documents = new DocumentsRepository(db);
  const tags = new TagsRepository(db);
  const meta = new MetaRepository(db);
  const events = new BroadcastAnnotationEventEmitter();
  const service = new AnnotationsService({ annotations, documents, tags, events });
  const syncMetadata = new IndexedDbSyncMetadataRepository(db);
  const historyEngine = createHistoryEngine(events, { annotationsService: service }, events, {
    documentForAnnotation: async (annotation) => documents.get(annotation.documentId),
  });
  const recoveryService = new RecoveryService({
    annotationsRepo: annotations,
    documentsRepo: documents,
    tagsRepo: tags,
    annotationsService: service,
    emitChanged: async (count) => {
      const { broadcastBackgroundEvent } = await import('@/messaging/server.js');
      await broadcastBackgroundEvent({ type: 'recovery.changed', count });
    },
  });
  const syncEngine = await createSyncEngine({
    db,
    adapter: createWebDavAdapter(),
    credentials: async () => {
      const settings = parseSettingsValue(
        (await api.storage?.sync?.get?.(SETTINGS_KEY))?.[SETTINGS_KEY],
      );
      if (settings.webdav.url.trim().length === 0) return null;
      return {
        url: settings.webdav.url,
        username: settings.webdav.username,
        password: settings.webdav.password,
      };
    },
    settings: async () =>
      parseSettingsValue((await api.storage?.sync?.get?.(SETTINGS_KEY))?.[SETTINGS_KEY]),
    alarms: api.alarms,
    events,
    annotationsService: service,
    recoveryService,
    metadataRepo: syncMetadata,
    eventBus: {
      emit: async (event) => {
        const { broadcastBackgroundEvent } = await import('@/messaging/server.js');
        await broadcastBackgroundEvent(event);
        if (event.type === 'sync.statusChanged' && event.error === 'Sync conflicts detected') {
          await broadcastConflictsChanged();
        }
      },
    },
  });
  const broadcastConflictsChanged = async (): Promise<void> => {
    const { broadcastBackgroundEvent } = await import('@/messaging/server.js');
    await broadcastBackgroundEvent({
      type: 'conflicts.changed',
      count: (await syncMetadata.listConflicts()).length,
    });
  };
  const conflictResolver = new ConflictResolver({
    syncMetadata,
    annotationsService: service,
    engine: { runOnce: (reason) => syncEngine.runOnce(reason) },
  });
  conflictResolver.addEventListener('conflict.resolved', () => void broadcastConflictsChanged());

  await seedDefaults(meta);
  await registerAlarms(api, meta);
  installLifecycleHooks(api, { metaRepo: meta });
  historyEngine.start();
  installCommandHandlers(api, historyEngine);
  installContextMenu(api);
  installAlarmHandlers(api);
  await syncEngine.start();

  const unregisterMessaging = registerBackgroundHandlers(
    wireMessagingHandlers(service, {
      documents,
      tags,
      meta,
      version: '0.1.0',
      browserApi: api,
      clearAllData: async () => {
        const [annotationRows, documentRows] = await Promise.all([
          db.count(STORES.annotations),
          db.count(STORES.documents),
        ]);
        await Promise.all([
          db.clear(STORES.annotations),
          db.clear(STORES.documents),
          db.clear(STORES.tags),
          api.storage?.local?.remove('annotaur:theme'),
          api.storage?.sync?.remove('annotaur:settings'),
        ]);
        return { annotations: annotationRows, documents: documentRows, settings: 1 };
      },
      syncEngine,
      conflictResolver,
      historyEngine,
      recoveryService,
      broadcastBackgroundEvent: async (event) => {
        const { broadcastBackgroundEvent } = await import('@/messaging/server.js');
        await broadcastBackgroundEvent(event);
        if (event.type === 'sync.statusChanged' && event.error === 'Sync conflicts detected') {
          await broadcastConflictsChanged();
        }
      },
    }),
  );
  state = { bootstrapped: true, unregisterMessaging, syncEngine, historyEngine };
};

export const getBootstrapState = (): BootstrapState => state;

export const resetBootstrapStateForTests = (): void => {
  state.unregisterMessaging?.();
  state.syncEngine?.stop();
  state.historyEngine?.stop();
  state = { bootstrapped: false };
};
