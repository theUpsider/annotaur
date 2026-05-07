import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { closeDb, DB_VERSION, getDeviceId, openDb, STORES } from '@/storage/index.js';

import { resetDatabase } from './helpers.js';

describe('storage db', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('creates schema v3 stores on open', async () => {
    /** @requirement EIR-014 */
    const db = await openDb();

    expect(db.version).toBe(DB_VERSION);
    expect([...db.objectStoreNames]).toEqual([
      STORES.annotations,
      STORES.documents,
      STORES.meta,
      STORES.recoverySnapshots,
      STORES.syncMetadata,
      STORES.tags,
    ]);

    closeDb(db);
  });

  it('creates a device id meta record', async () => {
    /** @requirement FR-020 */
    const db = await openDb();

    await expect(getDeviceId(db)).resolves.toMatch(/^[0-9a-f-]{36}$/iu);

    closeDb(db);
  });

  it('keeps the same device id across close and reopen', async () => {
    /** @requirement FR-020 */
    const first = await openDb();
    const deviceId = await getDeviceId(first);
    closeDb(first);

    const second = await openDb();
    await expect(getDeviceId(second)).resolves.toBe(deviceId);
    closeDb(second);
  });
});
