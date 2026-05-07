// @requirement FR-034 FR-052 FR-053 FR-054 FR-055 FR-056 FR-060 FR-061

import type { Annotation, DocumentRef } from '@shared/index.js';

import type { AnnotationsService } from '@/core/annotations/index.js';
import type { AnnotationsRepository, DocumentsRepository } from '@/storage/index.js';
import {
  WebDavError,
  type WebDavAdapter,
  type WebDavCredentials,
  type WebDavErrorCode,
} from '@/sync/webdav/index.js';

import { manifestPath, pathForKind, type RemoteResourceKind } from './paths.js';
import type {
  SyncPlan,
  PushPlanItem,
  PullPlanItem,
  RemoteDeletePlanItem,
  LocalDeletePlanItem,
} from './change-detection.js';
import {
  deserializeManifest,
  serializeManifest,
  type ManifestResources,
} from './serialization/manifest.js';
import {
  deserializeAnnotation,
  deserializeDocument,
  serializeAnnotation,
  serializeDocument,
} from './serialization/wire-format.js';
import type { SyncMetadataRepository, SyncResourceState } from './state/sync-metadata.js';
import type { RecoveryService } from '@/sync/recovery/index.js';

export type ExecuteError = {
  readonly resourceId: string;
  readonly code: WebDavErrorCode;
  readonly message: string;
};

export type ExecuteResult = {
  readonly pushed: number;
  readonly pulled: number;
  readonly deletedRemote: number;
  readonly deletedLocal: number;
  readonly conflicts: SyncResourceState[];
  readonly errors: ExecuteError[];
};

export type ExecuteContext = {
  readonly adapter: WebDavAdapter;
  readonly creds: WebDavCredentials;
  readonly metadataRepo: SyncMetadataRepository;
  readonly annotationsRepo: Pick<AnnotationsRepository, 'put' | 'hardDelete'>;
  readonly annotationsService?: Pick<AnnotationsService, 'restoreSnapshot'>;
  readonly documentsRepo: Pick<DocumentsRepository, 'put' | 'upsertByUrl'>;
  readonly signal?: AbortSignal;
  readonly onProgress?: (event: ExecuteProgressEvent) => void;
  readonly manifestEtag?: string;
  readonly remoteManifest?: ManifestResources;
  readonly recoveryService?: Pick<RecoveryService, 'snapshotNow'>;
};

export type ExecuteProgressEvent = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
  readonly phase: 'pushed' | 'pulled' | 'deletedRemote' | 'deletedLocal' | 'conflict' | 'error';
};

type MutableExecuteResult = {
  pushed: number;
  pulled: number;
  deletedRemote: number;
  deletedLocal: number;
  conflicts: SyncResourceState[];
  errors: ExecuteError[];
};

type ManifestWriteState = {
  resources: Record<string, ManifestResources[string]>;
  etag: string | undefined;
};

const CONCURRENCY = 4;
const MANIFEST_RETRIES = 2;

export const execute = async (plan: SyncPlan, ctx: ExecuteContext): Promise<ExecuteResult> => {
  const result: MutableExecuteResult = emptyResult();
  const manifest: ManifestWriteState = {
    resources: { ...(ctx.remoteManifest ?? {}) },
    etag: ctx.manifestEtag,
  };
  const semaphore = new Semaphore(CONCURRENCY);

  await snapshotBeforeDestructivePush(plan, ctx);
  await runGroup(plan.toPush, semaphore, (item) => pushOne(item, ctx, result, manifest));
  if (shouldStop(ctx, result)) return result;
  await runGroup(plan.toPull, semaphore, (item) => pullOne(item, ctx, result, manifest));
  if (shouldStop(ctx, result)) return result;
  await runGroup(plan.toDeleteRemote, semaphore, (item) =>
    deleteRemoteOne(item, ctx, result, manifest),
  );
  if (shouldStop(ctx, result)) return result;
  await runGroup(plan.toDeleteLocal, semaphore, (item) =>
    deleteLocalOne(item, ctx, result, manifest),
  );

  for (const conflict of plan.conflicts) {
    const state = await conflictState(
      conflict.id,
      conflict.kind,
      conflict.remotePath,
      conflict.remoteEtag,
      Date.now(),
      ctx,
    );
    await ctx.metadataRepo.recordConflict(state);
    result.conflicts.push(state);
    ctx.onProgress?.({ id: conflict.id, kind: conflict.kind, phase: 'conflict' });
  }

  if (!shouldStop(ctx, result) && changed(result)) {
    await writeManifest(ctx, manifest, result);
  }
  return result;
};

const pushOne = async (
  item: PushPlanItem,
  ctx: ExecuteContext,
  result: MutableExecuteResult,
  manifest: ManifestWriteState,
): Promise<void> => {
  if (ctx.signal?.aborted === true)
    return recordError(result, item.id, 'network', 'Sync run aborted', ctx);
  const path = pathForKind(item.kind, item.id);
  try {
    const body = serializePayload(item);
    const write = await ctx.adapter.put(ctx.creds, path, body.bytes, {
      contentType: body.contentType,
      ...(item.ifMatch === undefined ? {} : { ifMatch: item.ifMatch }),
      ...(item.ifNoneMatch === undefined ? {} : { ifNoneMatch: item.ifNoneMatch }),
      ...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
    });
    const etag = write.etag ?? item.ifMatch ?? `local-${Date.now()}`;
    const now = Date.now();
    await ctx.metadataRepo.upsert({
      id: item.id,
      kind: item.kind,
      remoteEtag: etag,
      remotePath: path,
      localUpdatedAt: localUpdatedAt(item.localPayload),
      lastPushedAt: now,
      dirty: false,
    });
    manifest.resources[item.id] = {
      kind: item.kind,
      etag,
      lastModified: now,
      ...(item.kind === 'tombstone' ? { deleted: true } : {}),
    };
    result.pushed += 1;
    ctx.onProgress?.({ id: item.id, kind: item.kind, phase: 'pushed' });
  } catch (error) {
    await handleResourceError(error, item.id, item.kind, path, ctx, result);
  }
};

const snapshotBeforeDestructivePush = async (
  plan: SyncPlan,
  ctx: ExecuteContext,
): Promise<void> => {
  if (ctx.recoveryService === undefined || !hasDestructivePush(plan)) return;
  try {
    await ctx.recoveryService.snapshotNow('pre-push');
  } catch (error) {
    ctx.onProgress?.({
      id: `recovery:${error instanceof Error ? error.message : 'snapshot-failed'}`,
      kind: 'tombstone',
      phase: 'error',
    });
  }
};

const hasDestructivePush = (plan: SyncPlan): boolean =>
  plan.toDeleteRemote.length > 0 ||
  plan.toDeleteLocal.length > 0 ||
  plan.toPush.some(
    (item) =>
      item.kind === 'tombstone' || item.ifMatch !== undefined || item.ifNoneMatch === undefined,
  );

const pullOne = async (
  item: PullPlanItem,
  ctx: ExecuteContext,
  result: MutableExecuteResult,
  manifest: ManifestWriteState,
): Promise<void> => {
  if (ctx.signal?.aborted === true)
    return recordError(result, item.id, 'network', 'Sync run aborted', ctx);
  try {
    const remote = await ctx.adapter.get(ctx.creds, item.remotePath, { signal: ctx.signal });
    if (item.kind === 'annotation') {
      const parsed = deserializeAnnotation(remote.body);
      if (!parsed.ok) return recordError(result, item.id, 'parseError', parsed.error, ctx);
      // Decision: pulled annotations are tagged as sync-origin when a service surface is available, so history recording skips them while sync dirty tracking can still observe service events.
      if (ctx.annotationsService !== undefined) {
        await ctx.annotationsService.restoreSnapshot(parsed.value, { origin: 'sync' });
      } else {
        await ctx.annotationsRepo.put(parsed.value);
      }
    } else if (item.kind === 'document') {
      const parsed = deserializeDocument(remote.body);
      if (!parsed.ok) return recordError(result, item.id, 'parseError', parsed.error, ctx);
      await ctx.documentsRepo.put(parsed.value);
    }
    const now = Date.now();
    await ctx.metadataRepo.upsert({
      id: item.id,
      kind: item.kind,
      remoteEtag: remote.etag ?? item.remoteEtag,
      remotePath: item.remotePath,
      localUpdatedAt: now,
      lastPulledAt: now,
      dirty: false,
    });
    manifest.resources[item.id] = {
      kind: item.kind,
      etag: remote.etag ?? item.remoteEtag,
      lastModified: remote.lastModified ?? now,
    };
    result.pulled += 1;
    ctx.onProgress?.({ id: item.id, kind: item.kind, phase: 'pulled' });
  } catch (error) {
    await handleResourceError(error, item.id, item.kind, item.remotePath, ctx, result);
  }
};

const deleteRemoteOne = async (
  item: RemoteDeletePlanItem,
  ctx: ExecuteContext,
  result: MutableExecuteResult,
  manifest: ManifestWriteState,
): Promise<void> => {
  if (ctx.signal?.aborted === true)
    return recordError(result, item.id, 'network', 'Sync run aborted', ctx);
  try {
    await ctx.adapter.delete(ctx.creds, item.remotePath, {
      ...(item.ifMatch === undefined ? {} : { ifMatch: item.ifMatch }),
      ...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
    });
    delete manifest.resources[item.id];
    await ctx.metadataRepo.remove(item.id);
    result.deletedRemote += 1;
    ctx.onProgress?.({ id: item.id, kind: item.kind, phase: 'deletedRemote' });
  } catch (error) {
    await handleResourceError(error, item.id, item.kind, item.remotePath, ctx, result);
  }
};

const deleteLocalOne = async (
  item: LocalDeletePlanItem,
  ctx: ExecuteContext,
  result: MutableExecuteResult,
  _manifest: ManifestWriteState,
): Promise<void> => {
  if (item.kind === 'annotation') {
    await ctx.annotationsRepo.hardDelete(
      item.id as Parameters<AnnotationsRepository['hardDelete']>[0],
    );
  }
  await ctx.metadataRepo.remove(item.id);
  result.deletedLocal += 1;
  ctx.onProgress?.({ id: item.id, kind: item.kind, phase: 'deletedLocal' });
};

const writeManifest = async (
  ctx: ExecuteContext,
  state: ManifestWriteState,
  result: MutableExecuteResult,
): Promise<void> => {
  // Decision: manifest is written last, then refetched/merged for two precondition retries to keep the cold-pull index eventually consistent without locking.
  for (let attempt = 0; attempt <= MANIFEST_RETRIES; attempt += 1) {
    try {
      const payload = serializeManifest({
        version: 1,
        generatedAt: Date.now(),
        resources: state.resources,
      });
      const write = await ctx.adapter.put(ctx.creds, manifestPath(), payload.bytes, {
        contentType: 'application/json',
        ...(state.etag === undefined ? {} : { ifMatch: state.etag }),
        ...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
      });
      state.etag = write.etag;
      return;
    } catch (error) {
      const dav = toDavError(error);
      if (dav.code !== 'precondition' || attempt === MANIFEST_RETRIES) {
        recordError(result, 'manifest', dav.code, dav.message, ctx);
        return;
      }
      await refetchManifest(ctx, state, result);
    }
  }
};

const refetchManifest = async (
  ctx: ExecuteContext,
  state: ManifestWriteState,
  result: MutableExecuteResult,
): Promise<void> => {
  try {
    const remote = await ctx.adapter.get(ctx.creds, manifestPath(), {
      ...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
    });
    const parsed = deserializeManifest(remote.body);
    if (!parsed.ok) {
      recordError(result, 'manifest', 'parseError', parsed.error, ctx);
      return;
    }
    state.resources = { ...parsed.value.resources, ...state.resources };
    state.etag = remote.etag;
  } catch (error) {
    const dav = toDavError(error);
    recordError(result, 'manifest', dav.code, dav.message, ctx);
  }
};

const handleResourceError = async (
  error: unknown,
  id: string,
  kind: RemoteResourceKind,
  path: string,
  ctx: ExecuteContext,
  result: MutableExecuteResult,
): Promise<void> => {
  const dav = toDavError(error);
  if (dav.code === 'precondition') {
    const state = await conflictState(id, kind, path, 'unknown', Date.now(), ctx);
    await ctx.metadataRepo.recordConflict(state);
    result.conflicts.push(state);
    ctx.onProgress?.({ id, kind, phase: 'conflict' });
    return;
  }
  recordError(result, id, dav.code, dav.message, ctx);
  ctx.onProgress?.({ id, kind, phase: 'error' });
};

const serializePayload = (item: PushPlanItem) => {
  if (item.kind === 'annotation') return serializeAnnotation(item.localPayload as Annotation);
  if (item.kind === 'document') return serializeDocument(item.localPayload as DocumentRef);
  const json = JSON.stringify({ version: 1, kind: 'tombstone', value: item.localPayload });
  return {
    json,
    bytes: new TextEncoder().encode(json).buffer,
    contentType: 'application/json' as const,
  };
};

const localUpdatedAt = (payload: PushPlanItem['localPayload']): number => {
  if ('updatedAt' in payload && typeof payload.updatedAt === 'string')
    return Date.parse(payload.updatedAt);
  if ('deletedAt' in payload && typeof payload.deletedAt === 'number') return payload.deletedAt;
  return Date.now();
};

const conflictState = async (
  id: string,
  kind: RemoteResourceKind,
  remotePath: string,
  remoteEtag: string,
  now: number,
  ctx: ExecuteContext,
): Promise<
  Omit<SyncResourceState, 'conflict'> & {
    readonly conflict: NonNullable<SyncResourceState['conflict']>;
  }
> => {
  const remoteSnapshot = await readRemoteSnapshot(ctx, kind, remotePath);
  return {
    id,
    kind,
    remoteEtag,
    remotePath,
    localUpdatedAt: now,
    dirty: true,
    conflict: {
      remoteEtag,
      remoteUpdatedAt: now,
      detectedAt: now,
      ...(remoteSnapshot === undefined ? {} : { remoteSnapshot }),
    },
  };
};

const readRemoteSnapshot = async (
  ctx: ExecuteContext,
  kind: RemoteResourceKind,
  remotePath: string,
): Promise<unknown> => {
  try {
    const remote = await ctx.adapter.get(ctx.creds, remotePath, {
      ...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
    });
    if (kind === 'annotation') {
      const parsed = deserializeAnnotation(remote.body);
      return parsed.ok ? parsed.value : undefined;
    }
    if (kind === 'document') {
      const parsed = deserializeDocument(remote.body);
      return parsed.ok ? parsed.value : undefined;
    }
    const text = new TextDecoder().decode(remote.body);
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

const runGroup = async <Item>(
  items: readonly Item[],
  semaphore: Semaphore,
  work: (item: Item) => Promise<void>,
): Promise<void> => {
  await Promise.all(items.map((item) => semaphore.run(() => work(item))));
};

class Semaphore {
  #active = 0;
  readonly #queue: Array<() => void> = [];
  constructor(private readonly limit: number) {}
  async run<T>(work: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await work();
    } finally {
      this.release();
    }
  }
  private acquire(): Promise<void> {
    if (this.#active < this.limit) {
      this.#active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) =>
      this.#queue.push(() => {
        this.#active += 1;
        resolve();
      }),
    );
  }
  private release(): void {
    this.#active -= 1;
    this.#queue.shift()?.();
  }
}

const emptyResult = (): MutableExecuteResult => ({
  pushed: 0,
  pulled: 0,
  deletedRemote: 0,
  deletedLocal: 0,
  conflicts: [],
  errors: [],
});

const changed = (result: ExecuteResult): boolean =>
  result.pushed + result.pulled + result.deletedRemote + result.deletedLocal > 0;

const shouldStop = (ctx: ExecuteContext, result: ExecuteResult): boolean =>
  ctx.signal?.aborted === true ||
  result.errors.some((error) => error.code === 'auth' || error.code === 'forbidden');

const recordError = (
  result: MutableExecuteResult,
  resourceId: string,
  code: WebDavErrorCode,
  message: string,
  _ctx: ExecuteContext,
): void => {
  result.errors.push({ resourceId, code, message });
};

const toDavError = (error: unknown): WebDavError =>
  error instanceof WebDavError
    ? error
    : new WebDavError('network', error instanceof Error ? error.message : String(error));
