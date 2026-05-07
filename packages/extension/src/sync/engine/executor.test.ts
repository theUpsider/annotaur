import { describe, expect, it, vi } from 'vitest';
import type { Annotation, DocumentRef } from '@shared/index.js';

import { annotation, documentRef } from '../../../tests/fixtures/messages.js';
import { InMemoryWebDavAdapter, WebDavError, type WebDavAdapter } from '@/sync/webdav/index.js';
import { allRequests } from '../../../tests/fixtures/messages.js';

import { execute } from './executor.js';
import { annotationPath, documentPath, manifestPath } from './paths.js';
import { serializeAnnotation, serializeDocument } from './serialization/wire-format.js';
import { serializeManifest } from './serialization/manifest.js';
import type { SyncMetadataRepository, SyncResourceState } from './state/sync-metadata.js';
import type { SyncPlan } from './change-detection.js';

const creds = allRequests.find((request) => request.type === 'webdav.test')?.credentials;
if (creds === undefined) throw new Error('WebDAV fixture credentials missing');

describe('sync executor', () => {
  it('pushes three resources and pulls two resources', async () => {
    /** @requirement FR-052 FR-053 */
    const adapter = await preparedAdapter();
    await adapter.put(
      creds,
      annotationPath('ann_remote'),
      serializeAnnotation({ ...annotation, id: 'ann_remote' as Annotation['id'] }).bytes,
      { contentType: 'application/json' },
    );
    await adapter.put(
      creds,
      documentPath('doc_remote'),
      serializeDocument({
        ...documentRef,
        id: 'doc_remote' as DocumentRef['id'],
        url: 'https://r.example',
        canonicalUrl: 'https://r.example',
      }).bytes,
      { contentType: 'application/json' },
    );
    const ctx = harness(adapter);
    const result = await execute(
      {
        ...emptyPlan(),
        toPush: [push('ann_1'), push('ann_2'), docPush('doc_1')],
        toPull: [
          {
            id: 'ann_remote',
            kind: 'annotation',
            remoteEtag: 'ra',
            remotePath: annotationPath('ann_remote'),
          },
          {
            id: 'doc_remote',
            kind: 'document',
            remoteEtag: 'rd',
            remotePath: documentPath('doc_remote'),
          },
        ],
      },
      ctx,
    );
    expect(result.pushed).toBe(3);
    expect(result.pulled).toBe(2);
    expect(ctx.annotationsRepo.put).toHaveBeenCalledTimes(1);
    expect(ctx.documentsRepo.put).toHaveBeenCalledTimes(1);
  });

  it('turns push precondition failure into a conflict', async () => {
    /** @requirement FR-054 */
    const adapter = await preparedAdapter();
    await adapter.put(
      creds,
      annotationPath('ann_1'),
      serializeAnnotation({ ...annotation, id: 'ann_1' as Annotation['id'] }).bytes,
    );
    const result = await execute(
      { ...emptyPlan(), toPush: [{ ...push('ann_1'), ifNoneMatch: '*' }] },
      harness(adapter),
    );
    expect(result.conflicts).toHaveLength(1);
  });

  it('aborts run on auth failure', async () => {
    /** @requirement FR-060 */
    const adapter = await preparedAdapter({ putError: new WebDavError('auth', 'auth failed') });
    const result = await execute(
      { ...emptyPlan(), toPush: [push('ann_1'), push('ann_2')] },
      harness(adapter),
    );
    expect(result.errors[0]).toMatchObject({ code: 'auth' });
  });

  it('continues after network errors', async () => {
    /** @requirement FR-062 */
    const adapter = await preparedAdapter({ failFirstPutNetwork: true });
    const result = await execute(
      { ...emptyPlan(), toPush: [push('ann_1'), push('ann_2')] },
      harness(adapter),
    );
    expect(result.errors[0]).toMatchObject({ code: 'network' });
    expect(result.pushed).toBe(1);
  });

  it('progress callback fires per resource', async () => {
    /** @requirement FR-059 */
    const adapter = await preparedAdapter();
    const progress = vi.fn();
    await execute(
      { ...emptyPlan(), toPush: [push('ann_1')] },
      harness(adapter, { onProgress: progress }),
    );
    expect(progress).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ann_1', phase: 'pushed' }),
    );
  });

  it('retries manifest write on precondition', async () => {
    /** @requirement FR-061 */
    const adapter = await preparedAdapter({ manifestPreconditionOnce: true });
    const result = await execute(
      { ...emptyPlan(), toPush: [push('ann_1')] },
      harness(adapter, { manifestEtag: 'old' }),
    );
    expect(result.errors).toHaveLength(0);
    await expect(adapter.get(creds, manifestPath())).resolves.toBeTruthy();
  });

  it('signal abort surfaces network error and stops', async () => {
    /** @requirement FR-060 */
    const adapter = await preparedAdapter();
    const controller = new AbortController();
    controller.abort();
    const result = await execute(
      { ...emptyPlan(), toPush: [push('ann_1'), push('ann_2')] },
      harness(adapter, { signal: controller.signal }),
    );
    expect(result.errors[0]).toMatchObject({ code: 'network' });
    expect(result.pushed).toBe(0);
  });

  it('deletes remote resources with if-match', async () => {
    /** @requirement FR-056 */
    const adapter = await preparedAdapter();
    const write = await adapter.put(
      creds,
      annotationPath('ann_1'),
      serializeAnnotation({ ...annotation, id: 'ann_1' as Annotation['id'] }).bytes,
    );
    const result = await execute(
      {
        ...emptyPlan(),
        toDeleteRemote: [
          {
            id: 'ann_1',
            kind: 'annotation',
            remotePath: annotationPath('ann_1'),
            ...(write.etag === undefined ? {} : { ifMatch: write.etag }),
          },
        ],
      },
      harness(adapter),
    );
    expect(result.deletedRemote).toBe(1);
  });

  it('deletes local annotation and metadata', async () => {
    /** @requirement FR-056 */
    const ctx = harness(await preparedAdapter());
    const result = await execute(
      { ...emptyPlan(), toDeleteLocal: [{ id: 'ann_1', kind: 'annotation' }] },
      ctx,
    );
    expect(result.deletedLocal).toBe(1);
    expect(ctx.annotationsRepo.hardDelete).toHaveBeenCalledWith('ann_1');
  });

  it('records parse errors on malformed pulls', async () => {
    /** @requirement FR-053 */
    const adapter = await preparedAdapter();
    await adapter.put(creds, annotationPath('ann_bad'), '{bad');
    const result = await execute(
      {
        ...emptyPlan(),
        toPull: [
          {
            id: 'ann_bad',
            kind: 'annotation',
            remoteEtag: 'e',
            remotePath: annotationPath('ann_bad'),
          },
        ],
      },
      harness(adapter),
    );
    expect(result.errors[0]).toMatchObject({ code: 'parseError' });
  });

  it('captures server errors and continues', async () => {
    /** @requirement FR-062 */
    const adapter = await preparedAdapter({
      putError: new WebDavError('serverError', 'server failed'),
    });
    const result = await execute({ ...emptyPlan(), toPush: [push('ann_1')] }, harness(adapter));
    expect(result.errors[0]).toMatchObject({ code: 'serverError' });
  });

  it('records explicit planner conflicts in metadata', async () => {
    /** @requirement FR-054 */
    const ctx = harness(await preparedAdapter());
    const result = await execute(
      {
        ...emptyPlan(),
        conflicts: [
          {
            id: 'ann_1',
            kind: 'annotation',
            remoteEtag: 'e2',
            remotePath: annotationPath('ann_1'),
            reason: 'etag-mismatch',
          },
        ],
      },
      ctx,
    );
    expect(result.conflicts[0]?.conflict?.remoteEtag).toBe('e2');
  });

  it('writes manifest last after resource changes', async () => {
    /** @requirement FR-053 */
    const adapter = await preparedAdapter();
    await execute({ ...emptyPlan(), toPush: [push('ann_1')] }, harness(adapter));
    const manifest = await adapter.get(creds, manifestPath());
    expect(new TextDecoder().decode(manifest.body)).toContain('ann_1');
  });

  it('uses document serialization for document pushes', async () => {
    /** @requirement FR-052 */
    const adapter = await preparedAdapter();
    await execute({ ...emptyPlan(), toPush: [docPush('doc_1')] }, harness(adapter));
    const remote = await adapter.get(creds, documentPath('doc_1'));
    expect(new TextDecoder().decode(remote.body)).toContain('document');
  });

  it('creates a recovery snapshot before destructive overwrite pushes', async () => {
    /** @requirement FR-176 */
    const snapshotNow = vi.fn(async () => ({
      id: 'rec',
      createdAt: 1,
      reason: 'pre-push' as const,
      annotations: [],
      documents: [],
      tags: [],
      sizeBytes: 0,
    }));
    await execute(
      {
        ...emptyPlan(),
        toPush: [
          {
            id: 'ann_1',
            kind: 'annotation',
            localPayload: { ...annotation, id: 'ann_1' as Annotation['id'] },
            ifMatch: 'remote-etag',
          },
        ],
      },
      harness(await preparedAdapter(), { recoveryService: { snapshotNow } }),
    );
    expect(snapshotNow).toHaveBeenCalledWith('pre-push');
  });

  it('does not snapshot before non-destructive create-only pushes', async () => {
    /** @requirement FR-176 */
    const snapshotNow = vi.fn(async () => ({
      id: 'rec',
      createdAt: 1,
      reason: 'pre-push' as const,
      annotations: [],
      documents: [],
      tags: [],
      sizeBytes: 0,
    }));
    await execute(
      { ...emptyPlan(), toPush: [push('ann_1')] },
      harness(await preparedAdapter(), { recoveryService: { snapshotNow } }),
    );
    expect(snapshotNow).not.toHaveBeenCalled();
  });

  it('continues destructive pushes when recovery snapshot fails', async () => {
    /** @requirement FR-176 */
    const progress = vi.fn();
    const snapshotNow = vi.fn(async () => {
      throw new Error('snapshot failed');
    });
    const adapter = await preparedAdapter();
    await adapter.put(
      creds,
      annotationPath('ann_1'),
      serializeAnnotation({ ...annotation, id: 'ann_1' as Annotation['id'] }).bytes,
    );
    const result = await execute(
      {
        ...emptyPlan(),
        toDeleteRemote: [{ id: 'ann_1', kind: 'annotation', remotePath: annotationPath('ann_1') }],
      },
      harness(adapter, { recoveryService: { snapshotNow }, onProgress: progress }),
    );
    expect(snapshotNow).toHaveBeenCalledWith('pre-push');
    expect(result.deletedRemote).toBe(1);
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'error' }));
  });
});

const emptyPlan = (): SyncPlan => ({
  toPush: [],
  toPull: [],
  toDeleteRemote: [],
  toDeleteLocal: [],
  conflicts: [],
});
const push = (id: string) => ({
  id,
  kind: 'annotation' as const,
  localPayload: { ...annotation, id: id as Annotation['id'] },
  ifNoneMatch: '*' as const,
});
const docPush = (id: string) => ({
  id,
  kind: 'document' as const,
  localPayload: {
    ...documentRef,
    id: id as DocumentRef['id'],
    url: `https://${id}.example`,
    canonicalUrl: `https://${id}.example`,
  },
  ifNoneMatch: '*' as const,
});

const preparedAdapter = async (
  opts: {
    readonly putError?: WebDavError;
    readonly failFirstPutNetwork?: boolean;
    readonly manifestPreconditionOnce?: boolean;
  } = {},
): Promise<WebDavAdapter> => {
  const base = new InMemoryWebDavAdapter();
  await base.mkcol(creds, 'annotaur/');
  await base.mkcol(creds, 'annotaur/annotations/');
  await base.mkcol(creds, 'annotaur/documents/');
  await base.mkcol(creds, 'annotaur/tombstones/');
  await base.put(
    creds,
    manifestPath(),
    serializeManifest({ version: 1, generatedAt: 1, resources: {} }).bytes,
  );
  let putCalls = 0;
  let manifestFailed = false;
  return {
    ...base,
    testConnection: (c, o) => base.testConnection(c, o),
    list: (c, p, o) => base.list(c, p, o),
    get: (c, p, o) => base.get(c, p, o),
    mkcol: (c, p, o) => base.mkcol(c, p, o),
    delete: (c, p, o) => base.delete(c, p, o),
    put: (c, p, b, o) => {
      putCalls += 1;
      if (opts.failFirstPutNetwork && putCalls === 2)
        return Promise.reject(new WebDavError('network', 'offline'));
      if (opts.putError !== undefined && p !== manifestPath()) return Promise.reject(opts.putError);
      if (opts.manifestPreconditionOnce && p === manifestPath() && !manifestFailed) {
        manifestFailed = true;
        return Promise.reject(new WebDavError('precondition', 'manifest changed'));
      }
      return base.put(c, p, b, o);
    },
  };
};

const harness = (adapter: WebDavAdapter, extra: Partial<Parameters<typeof execute>[1]> = {}) => {
  const states = new Map<string, SyncResourceState>();
  const metadataRepo: SyncMetadataRepository = {
    getAll: async () => [...states.values()],
    get: async (id) => states.get(id),
    upsert: async (state) => {
      states.set(state.id, state);
    },
    remove: async (id) => {
      states.delete(id);
    },
    markDirty: async () => undefined,
    recordConflict: async (state) => {
      states.set(state.id, state);
    },
    listDirty: async () => [...states.values()].filter((state) => state.dirty),
    listConflicts: async () => [...states.values()].filter((state) => state.conflict !== undefined),
  };
  return {
    adapter,
    creds,
    metadataRepo,
    annotationsRepo: {
      put: vi.fn(async () => undefined),
      hardDelete: vi.fn(async () => undefined),
    },
    documentsRepo: {
      put: vi.fn(async () => undefined),
      upsertByUrl: vi.fn(async () => documentRef),
    },
    ...extra,
  };
};
