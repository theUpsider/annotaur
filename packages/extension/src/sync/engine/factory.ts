// @requirement FR-051 FR-058 FR-059

import {
  BroadcastAnnotationEventEmitter,
  AnnotationsService,
  type AnnotationEventEmitter,
} from '@/core/annotations/index.js';
import {
  AnnotationsRepository,
  DocumentsRepository,
  openDb,
  TagsRepository,
  type AnnotaurDbSchema,
} from '@/storage/index.js';
import {
  createWebDavAdapter,
  type WebDavAdapter,
  type WebDavCredentials,
} from '@/sync/webdav/index.js';
import type { IDBPDatabase } from 'idb';
import type { BackgroundEvent } from '@shared/index.js';
import type { RecoveryService } from '@/sync/recovery/index.js';

import { SyncEngine, type SyncEngineSettings } from './engine.js';
import {
  IndexedDbSyncMetadataRepository,
  type SyncMetadataRepository,
} from './state/sync-metadata.js';
import type { SyncSchedulerDeps } from './scheduler.js';

export type CreateSyncEngineOptions = {
  readonly db?: IDBPDatabase<AnnotaurDbSchema>;
  readonly adapter?: WebDavAdapter;
  readonly credentials: () => Promise<WebDavCredentials | null>;
  readonly settings: () => Promise<SyncEngineSettings>;
  readonly alarms: SyncSchedulerDeps['alarms'];
  readonly eventBus: { readonly emit: (event: BackgroundEvent) => void | Promise<void> };
  readonly events?: AnnotationEventEmitter;
  readonly annotationsService?: AnnotationsService;
  readonly metadataRepo?: SyncMetadataRepository;
  readonly recoveryService?: Pick<RecoveryService, 'snapshotNow'>;
};

export const createSyncEngine = async (options: CreateSyncEngineOptions): Promise<SyncEngine> => {
  const db = options.db ?? (await openDb());
  const annotations = new AnnotationsRepository(db);
  const documents = new DocumentsRepository(db);
  const tags = new TagsRepository(db);
  const events = options.events ?? new BroadcastAnnotationEventEmitter();
  const annotationsService =
    options.annotationsService ?? new AnnotationsService({ annotations, documents, tags, events });
  return new SyncEngine({
    adapter: options.adapter ?? createWebDavAdapter(),
    credentials: options.credentials,
    settings: options.settings,
    metadataRepo: options.metadataRepo ?? new IndexedDbSyncMetadataRepository(db),
    annotationsRepo: annotations,
    documentsRepo: documents,
    annotationsService,
    events,
    alarms: options.alarms,
    eventBus: options.eventBus,
    ...(options.recoveryService === undefined ? {} : { recoveryService: options.recoveryService }),
  });
};

export const syncFactoryName = (): string => 'createSyncEngine';
