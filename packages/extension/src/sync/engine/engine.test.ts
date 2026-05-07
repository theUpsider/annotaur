import { describe, expect, it, vi } from 'vitest';
import type { Annotation, DocumentRef } from '@shared/index.js';

import { InMemoryAnnotationEventEmitter } from '@/core/annotations/index.js';
import type { AnnotationsService } from '@/core/annotations/index.js';
import type { AnnotationsRepository, DocumentsRepository } from '@/storage/index.js';
import { InMemoryWebDavAdapter, WebDavError, type WebDavCredentials } from '@/sync/webdav/index.js';
import { annotation, documentRef } from '../../../tests/fixtures/messages.js';
import { allRequests } from '../../../tests/fixtures/messages.js';

import { SyncEngine } from './engine.js';
import { annotationPath, manifestPath } from './paths.js';
import { serializeAnnotation } from './serialization/wire-format.js';
import type { SyncMetadataRepository, SyncResourceState } from './state/sync-metadata.js';

const creds = allRequests.find((request) => request.type === 'webdav.test')?.credentials;
if (creds === undefined) throw new Error('WebDAV fixture credentials missing');

describe('sync engine', () => {
  it('start with no creds emits error event through runOnce', async () => {
    /** @requirement FR-051 */
    const h = harness({ credentials: null });
    await h.engine.start();
    const result = await h.engine.runOnce('manual');
    expect(result.errors[0]).toMatchObject({ code: 'auth' });
    expect(h.statusEvents.at(-1)).toMatchObject({ state: 'error' });
  });

  it('runOnce cold-start creates root collections', async () => {
    /** @requirement FR-051 */
    const h = harness();
    await h.engine.runOnce('manual');
    await expect(h.adapter.list(creds, 'annotaur/')).resolves.toBeTruthy();
  });

  it('runOnce with empty local and remote is no-op', async () => {
    /** @requirement FR-061 */
    const h = harness();
    const result = await h.engine.runOnce('manual');
    expect(result).toMatchObject({ pushed: 0, pulled: 0, deletedRemote: 0, deletedLocal: 0 });
  });

  it('runOnce pushes a new annotation', async () => {
    /** @requirement FR-052 */
    const h = harness({ annotations: [annotation] });
    h.states.set(annotation.id, {
      id: annotation.id,
      kind: 'annotation',
      remotePath: annotationPath(annotation.id),
      localUpdatedAt: Date.parse(annotation.updatedAt),
      dirty: true,
    });
    const result = await h.engine.runOnce('manual');
    expect(result.pushed).toBe(1);
    await expect(h.adapter.get(creds, annotationPath(annotation.id))).resolves.toBeTruthy();
  });

  it('runOnce pulls a remote-only annotation', async () => {
    /** @requirement FR-053 */
    const h = harness();
    await h.adapter.mkcol(creds, 'annotaur/');
    await h.adapter.mkcol(creds, 'annotaur/annotations/');
    await h.adapter.mkcol(creds, 'annotaur/documents/');
    await h.adapter.mkcol(creds, 'annotaur/tombstones/');
    const write = await h.adapter.put(
      creds,
      annotationPath(annotation.id),
      serializeAnnotation(annotation).bytes,
      { contentType: 'application/json' },
    );
    await h.adapter.put(
      creds,
      manifestPath(),
      JSON.stringify({
        version: 1,
        generatedAt: 1,
        resources: { [annotation.id]: { kind: 'annotation', etag: write.etag, lastModified: 1 } },
      }),
    );
    const result = await h.engine.runOnce('manual');
    expect(result.pulled).toBe(1);
    expect(h.annotationsRepo.put).toHaveBeenCalledWith(annotation);
  });

  it('runOnce reports conflict via event', async () => {
    /** @requirement FR-054 */
    const h = harness({
      annotations: [
        { ...annotation, updatedAt: '2026-05-06T00:00:02.000Z' as Annotation['updatedAt'] },
      ],
    });
    h.states.set(annotation.id, {
      id: annotation.id,
      kind: 'annotation',
      remotePath: annotationPath(annotation.id),
      remoteEtag: 'old',
      localUpdatedAt: Date.parse(annotation.updatedAt),
      dirty: true,
    });
    await h.adapter.mkcol(creds, 'annotaur/');
    await h.adapter.mkcol(creds, 'annotaur/annotations/');
    await h.adapter.mkcol(creds, 'annotaur/documents/');
    await h.adapter.mkcol(creds, 'annotaur/tombstones/');
    await h.adapter.put(
      creds,
      manifestPath(),
      JSON.stringify({
        version: 1,
        generatedAt: 1,
        resources: { [annotation.id]: { kind: 'annotation', etag: 'new', lastModified: 2 } },
      }),
    );
    const result = await h.engine.runOnce('manual');
    expect(result.conflicts).toHaveLength(1);
    expect(h.statusEvents.at(-1)).toMatchObject({ state: 'error' });
  });

  it('auth error halts and emits', async () => {
    /** @requirement FR-060 */
    const adapter = new InMemoryWebDavAdapter(async () => ({
      ok: false,
      latencyMs: 1,
      error: new WebDavError('auth', 'bad auth'),
    }));
    const h = harness({ adapter });
    const result = await h.engine.runOnce('manual');
    expect(result.errors[0]).toMatchObject({ code: 'auth' });
  });

  it('stop unsubscribes events', async () => {
    /** @requirement FR-060 */
    const h = harness();
    await h.engine.start();
    h.engine.stop();
    h.events.emit({ type: 'annotation.created', annotation });
    await Promise.resolve();
    expect(h.states.size).toBe(0);
  });

  it('runOnce honors abort signal via stop', async () => {
    /** @requirement FR-060 */
    const h = harness({ adapter: new SlowAdapter() });
    const run = h.engine.runOnce('manual');
    h.engine.stop();
    const result = await run;
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('marks created annotations dirty on service event', async () => {
    /** @requirement FR-057 */
    const h = harness();
    await h.engine.start();
    h.events.emit({ type: 'annotation.created', annotation });
    await Promise.resolve();
    expect(h.states.get(annotation.id)?.dirty).toBe(true);
  });

  it('marks deleted annotations dirty on service event', async () => {
    /** @requirement FR-056 */
    const h = harness();
    await h.engine.start();
    h.events.emit({
      type: 'annotation.deleted',
      id: annotation.id,
      documentId: annotation.documentId,
    });
    await Promise.resolve();
    expect(h.states.get(annotation.id)?.dirty).toBe(true);
  });

  it('caches connection tests for five minutes', async () => {
    /** @requirement FR-061 */
    const adapter = new InMemoryWebDavAdapter();
    const spy = vi.spyOn(adapter, 'testConnection');
    const h = harness({ adapter });
    await h.engine.runOnce('one');
    await h.engine.runOnce('two');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

class SlowAdapter extends InMemoryWebDavAdapter {
  override testConnection(): Promise<never> {
    return new Promise((_resolve, reject) =>
      setTimeout(() => reject(new WebDavError('network', 'aborted')), 0),
    );
  }
}

const harness = (
  opts: {
    readonly credentials?: WebDavCredentials | null;
    readonly adapter?: InMemoryWebDavAdapter;
    readonly annotations?: readonly Annotation[];
    readonly documents?: readonly DocumentRef[];
  } = {},
) => {
  const adapter = opts.adapter ?? new InMemoryWebDavAdapter();
  const events = new InMemoryAnnotationEventEmitter();
  const statusEvents: Array<{ readonly state: string; readonly error?: string }> = [];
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
    markDirty: async (id, kind, updatedAt) => {
      states.set(id, {
        id,
        kind,
        remotePath: annotationPath(id),
        localUpdatedAt: updatedAt,
        dirty: true,
      });
    },
    recordConflict: async (state) => {
      states.set(state.id, state);
    },
    listDirty: async () => [...states.values()].filter((state) => state.dirty),
    listConflicts: async () => [...states.values()].filter((state) => state.conflict !== undefined),
  };
  const annotationsRepo: Pick<AnnotationsRepository, 'hardDelete' | 'listAll' | 'put'> = {
    listAll: vi.fn(async () => [...(opts.annotations ?? [])]),
    put: vi.fn(async () => undefined),
    hardDelete: vi.fn(async () => undefined),
  };
  const documentsRepo: Pick<DocumentsRepository, 'listAll' | 'put' | 'upsertByUrl'> = {
    listAll: vi.fn(async () => [...(opts.documents ?? [])]),
    put: vi.fn(async () => undefined),
    upsertByUrl: vi.fn(async () => documentRef),
  };
  const service = {
    listAll: annotationsRepo.listAll.bind(annotationsRepo),
    restoreSnapshot: vi.fn(async (item: Annotation) => {
      await annotationsRepo.put(item);
      return item;
    }),
  } as Partial<AnnotationsService> as AnnotationsService;
  const engine = new SyncEngine({
    adapter,
    credentials: async () => (opts.credentials === undefined ? creds : opts.credentials),
    settings: async () => ({
      webdav: { url: 'https://dav.example', username: 'u', syncOnChange: true },
      sync: { intervalMinutes: 15 },
    }),
    metadataRepo,
    annotationsRepo,
    documentsRepo,
    annotationsService: service,
    events,
    alarms: {
      clear: vi.fn(async () => true),
      create: vi.fn(async () => undefined),
      onAlarm: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    eventBus: {
      emit: (event) => {
        if (event.type === 'sync.statusChanged') statusEvents.push(event);
      },
    },
  });
  return { engine, adapter, events, statusEvents, states, annotationsRepo, documentsRepo };
};
