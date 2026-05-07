// @requirement FR-051 FR-052 FR-053 FR-054 FR-055 FR-056 FR-057 FR-058 FR-059 FR-060 FR-061 FR-062

import type { BackgroundEvent, Annotation } from '@shared/index.js';

import type { AnnotationEventEmitter, AnnotationsService } from '@/core/annotations/index.js';
import type { AnnotationsRepository, DocumentsRepository } from '@/storage/index.js';
import { WebDavError, type WebDavAdapter, type WebDavCredentials } from '@/sync/webdav/index.js';

import { planSync, type TombstoneRecord } from './change-detection.js';
import { execute, type ExecuteResult } from './executor.js';
import {
  annotationsCollectionPath,
  documentsCollectionPath,
  manifestPath,
  rootPath,
  tombstonesCollectionPath,
} from './paths.js';
import {
  deserializeManifest,
  emptyManifest,
  type ManifestResources,
} from './serialization/manifest.js';
import { serializeManifest } from './serialization/manifest.js';
import type { SyncMetadataRepository } from './state/sync-metadata.js';
import { SyncScheduler, type SyncSchedulerDeps, type SyncStatusState } from './scheduler.js';
import type { RecoveryService } from '@/sync/recovery/index.js';

export type SyncEngineSettings = {
  readonly webdav: {
    readonly url: string;
    readonly username: string;
    readonly syncOnChange: boolean;
  };
  readonly sync: { readonly intervalMinutes: number };
};

export type SyncEngineDeps = {
  readonly adapter: WebDavAdapter;
  readonly credentials: () => Promise<WebDavCredentials | null>;
  readonly settings: () => Promise<SyncEngineSettings>;
  readonly metadataRepo: SyncMetadataRepository;
  readonly annotationsRepo: Pick<AnnotationsRepository, 'hardDelete' | 'listAll' | 'put'>;
  readonly documentsRepo: Pick<DocumentsRepository, 'listAll' | 'put' | 'upsertByUrl'>;
  readonly annotationsService: AnnotationsService;
  readonly events: AnnotationEventEmitter;
  readonly alarms: SyncSchedulerDeps['alarms'];
  readonly eventBus: { readonly emit: (event: BackgroundEvent) => void | Promise<void> };
  readonly recoveryService?: Pick<RecoveryService, 'snapshotNow'>;
};

const TEST_CONNECTION_CACHE_MS = 5 * 60 * 1000;

export class SyncEngine {
  readonly #scheduler: SyncScheduler;
  #unsubscribe: (() => void) | undefined;
  #lastConnectionTestAt = 0;
  #abortController: AbortController | undefined;

  constructor(private readonly deps: SyncEngineDeps) {
    this.#scheduler = new SyncScheduler({
      alarms: deps.alarms,
      settings: { get: deps.settings },
      runOnce: (reason) => this.runOnce(reason),
      eventBus: deps.eventBus,
    });
  }

  async start(): Promise<void> {
    this.#unsubscribe = this.deps.events.subscribe?.((event) => void this.onAnnotationEvent(event));
    await this.#scheduler.start();
  }

  stop(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    this.#abortController?.abort();
    this.#scheduler.stop();
  }

  async runOnce(reason: string): Promise<ExecuteResult> {
    this.#abortController = new AbortController();
    const signal = this.#abortController.signal;
    const creds = await this.deps.credentials();
    if (creds === null) {
      const result = resultWithError('engine', 'auth', 'WebDAV credentials are not configured');
      await this.emitError(result.errors[0]?.message ?? 'WebDAV credentials are not configured');
      return result;
    }
    try {
      await this.ensureConnection(creds, signal);
      await this.ensureCollections(creds, signal);
      const manifest = await this.loadManifest(creds, signal);
      const [annotations, documents, metadata] = await Promise.all([
        this.deps.annotationsService.listAll({ includeDeleted: true }),
        this.deps.documentsRepo.listAll(),
        this.deps.metadataRepo.getAll(),
      ]);
      const tombstones = annotations
        .filter((item) => item.deletedAt !== null)
        .map(annotationTombstone);
      const plan = planSync({
        localAnnotations: annotations,
        localDocuments: documents,
        localTombstones: tombstones,
        metadata,
        remoteManifest: manifest.resources,
      });
      const executeCtx = {
        adapter: this.deps.adapter,
        creds,
        metadataRepo: this.deps.metadataRepo,
        annotationsRepo: this.deps.annotationsRepo,
        annotationsService: this.deps.annotationsService,
        documentsRepo: this.deps.documentsRepo,
        signal,
        remoteManifest: manifest.resources,
        ...(this.deps.recoveryService === undefined
          ? {}
          : { recoveryService: this.deps.recoveryService }),
        ...(manifest.etag === undefined ? {} : { manifestEtag: manifest.etag }),
      };
      const result = await execute(plan, executeCtx);
      await this.emitResult(result, reason);
      return result;
    } catch (error) {
      const dav =
        error instanceof WebDavError
          ? error
          : new WebDavError('network', error instanceof Error ? error.message : String(error));
      const result = resultWithError('engine', dav.code, dav.message);
      await this.emitError(dav.message);
      return result;
    }
  }

  getStatus(): SyncStatusState {
    return this.#scheduler.getStatus();
  }

  private async ensureConnection(creds: WebDavCredentials, signal: AbortSignal): Promise<void> {
    if (Date.now() - this.#lastConnectionTestAt < TEST_CONNECTION_CACHE_MS) {
      return;
    }
    const result = await this.deps.adapter.testConnection(creds, { signal });
    if (!result.ok) {
      throw result.error ?? new WebDavError('network', 'WebDAV connection test failed');
    }
    this.#lastConnectionTestAt = Date.now();
  }

  private async ensureCollections(creds: WebDavCredentials, signal: AbortSignal): Promise<void> {
    // Decision: MKCOL conflicts are ignored because an existing Annotaur collection is success for idempotent restart.
    for (const path of [
      rootPath(),
      annotationsCollectionPath(),
      documentsCollectionPath(),
      tombstonesCollectionPath(),
    ]) {
      try {
        await this.deps.adapter.mkcol(creds, path, { signal });
      } catch (error) {
        if (!(error instanceof WebDavError) || error.code !== 'conflict') {
          throw error;
        }
      }
    }
  }

  private async loadManifest(
    creds: WebDavCredentials,
    signal: AbortSignal,
  ): Promise<{ readonly resources: ManifestResources; readonly etag?: string }> {
    try {
      const remote = await this.deps.adapter.get(creds, manifestPath(), { signal });
      const parsed = deserializeManifest(remote.body);
      if (!parsed.ok) throw new WebDavError('parseError', parsed.error);
      return {
        resources: parsed.value.resources,
        ...(remote.etag === undefined ? {} : { etag: remote.etag }),
      };
    } catch (error) {
      if (error instanceof WebDavError && error.code === 'notFound') {
        const empty = emptyManifest();
        await this.deps.adapter.put(creds, manifestPath(), serializeManifest(empty).bytes, {
          contentType: 'application/json',
          signal,
        });
        return { resources: empty.resources };
      }
      throw error;
    }
  }

  private async onAnnotationEvent(event: BackgroundEvent): Promise<void> {
    if (isAnnotationSyncOrigin(event)) return;
    if (event.type === 'annotation.created' || event.type === 'annotation.updated') {
      await this.deps.metadataRepo.markDirty(
        event.annotation.id,
        'annotation',
        Date.parse(event.annotation.updatedAt),
      );
      await this.#scheduler.onLocalChange(event.annotation.id);
    }
    if (event.type === 'annotation.deleted') {
      await this.deps.metadataRepo.markDirty(event.id, 'annotation', Date.now());
      await this.#scheduler.onLocalChange(event.id);
    }
    if (
      event.type === 'annotation.bulkImported' ||
      event.type === 'annotation.bulkUpdated' ||
      event.type === 'annotation.bulkDeleted'
    ) {
      for (const annotation of event.annotations) {
        await this.deps.metadataRepo.markDirty(
          annotation.id,
          'annotation',
          Date.parse(annotation.updatedAt),
        );
        await this.#scheduler.onLocalChange(annotation.id);
      }
    }
  }

  private async emitResult(result: ExecuteResult, _reason: string): Promise<void> {
    if (result.conflicts.length > 0) {
      await this.deps.eventBus.emit({
        type: 'sync.statusChanged',
        state: 'error',
        error: 'Sync conflicts detected',
        sequence: Date.now(),
      });
    }
  }

  private async emitError(error: string): Promise<void> {
    await this.deps.eventBus.emit({
      type: 'sync.statusChanged',
      state: 'error',
      error,
      sequence: Date.now(),
    });
  }
}

const annotationTombstone = (annotation: Annotation): TombstoneRecord => ({
  id: annotation.id,
  kind: 'tombstone',
  targetKind: 'annotation',
  deletedAt: annotation.deletedAt === null ? Date.now() : Date.parse(annotation.deletedAt),
});

const isAnnotationSyncOrigin = (event: BackgroundEvent): boolean =>
  (event.type === 'annotation.created' ||
    event.type === 'annotation.updated' ||
    event.type === 'annotation.deleted' ||
    event.type === 'annotation.bulkImported' ||
    event.type === 'annotation.bulkUpdated' ||
    event.type === 'annotation.bulkDeleted') &&
  event.origin === 'sync';

const resultWithError = (
  resourceId: string,
  code: ExecuteResult['errors'][number]['code'],
  message: string,
): ExecuteResult => ({
  pushed: 0,
  pulled: 0,
  deletedRemote: 0,
  deletedLocal: 0,
  conflicts: [],
  errors: [{ resourceId, code, message }],
});
