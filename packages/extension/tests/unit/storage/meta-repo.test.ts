import { iso8601 } from '@shared/index.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { closeDb, DB_VERSION, MetaRepository, openDb } from '@/storage/index.js';

import { resetDatabase } from './helpers.js';

describe('MetaRepository', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('returns the initialized schema version', async () => {
    /** @requirement EIR-014 */
    const db = await openDb();
    const repo = new MetaRepository(db);

    await expect(repo.getSchemaVersion()).resolves.toBe(DB_VERSION);
    closeDb(db);
  });

  it('returns the initialized device id', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new MetaRepository(db);

    await expect(repo.getDeviceId()).resolves.toMatch(/^[0-9a-f-]{36}$/iu);
    closeDb(db);
  });

  it('round-trips lastSyncedAt', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new MetaRepository(db);
    const syncedAt = iso8601('2026-05-06T05:00:00.000Z');

    await expect(repo.getLastSyncedAt()).resolves.toBeNull();
    await repo.setLastSyncedAt(syncedAt);

    await expect(repo.getLastSyncedAt()).resolves.toBe(syncedAt);
    closeDb(db);
  });
});
