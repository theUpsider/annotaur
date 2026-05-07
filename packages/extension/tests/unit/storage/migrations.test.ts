import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  applyMigrations,
  DB_NAME,
  DB_VERSION,
  STORES,
  type AnnotaurDbSchema,
} from '@/storage/index.js';

import { resetDatabase } from './helpers.js';

describe('storage migrations', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('migrates v0 to v1 with all stores and indexes', async () => {
    /** @requirement EIR-014 */
    const db = await openDB<AnnotaurDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(database, oldVersion, newVersion, transaction) {
        void applyMigrations(database, oldVersion, newVersion, transaction);
      },
    });

    const tx = db.transaction([STORES.annotations, STORES.documents, STORES.tags, STORES.meta]);
    expect([...tx.objectStore(STORES.annotations).indexNames]).toEqual([
      'by_color',
      'by_document',
      'by_document_active',
      'by_kind',
      'by_tag',
      'by_updatedAt',
    ]);
    expect([...tx.objectStore(STORES.documents).indexNames]).toEqual([
      'by_canonicalUrl',
      'by_updatedAt',
    ]);
    expect([...tx.objectStore(STORES.tags).indexNames]).toEqual(['by_name']);
    expect(tx.objectStore(STORES.meta).keyPath).toBe('key');
    await tx.done;
    db.close();
  });
});
