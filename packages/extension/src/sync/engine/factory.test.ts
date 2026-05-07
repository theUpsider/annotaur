import { describe, expect, it, vi } from 'vitest';
import { InMemoryAnnotationEventEmitter } from '@/core/annotations/index.js';
import { InMemoryWebDavAdapter } from '@/sync/webdav/index.js';
import { allRequests } from '../../../tests/fixtures/messages.js';

import { createSyncEngine, syncFactoryName } from './factory.js';
import type { SyncMetadataRepository } from './state/sync-metadata.js';

const creds = allRequests.find((request) => request.type === 'webdav.test')?.credentials;
if (creds === undefined) throw new Error('WebDAV fixture credentials missing');

describe('sync engine factory', () => {
  it('creates an engine with injected dependencies', async () => {
    /** @requirement FR-051 */
    const engine = await createSyncEngine({
      adapter: new InMemoryWebDavAdapter(),
      credentials: async () => creds,
      settings: async () => ({
        webdav: { url: creds.url, username: creds.username, syncOnChange: true },
        sync: { intervalMinutes: 15 },
      }),
      alarms: alarms(),
      eventBus: { emit: vi.fn() },
      events: new InMemoryAnnotationEventEmitter(),
      metadataRepo: repo(),
    });
    expect(engine.getStatus()).toBe('idle');
  });

  it('exports a factory name for diagnostics', () => {
    expect(syncFactoryName()).toBe('createSyncEngine');
  });
});

const alarms = () => ({
  clear: vi.fn(async () => true),
  create: vi.fn(async () => undefined),
  onAlarm: { addListener: vi.fn(), removeListener: vi.fn() },
});

const repo = (): SyncMetadataRepository => ({
  getAll: async () => [],
  get: async () => undefined,
  upsert: async () => undefined,
  remove: async () => undefined,
  markDirty: async () => undefined,
  recordConflict: async () => undefined,
  listDirty: async () => [],
  listConflicts: async () => [],
});
