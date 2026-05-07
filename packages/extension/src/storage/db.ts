import { openDB, type IDBPDatabase } from 'idb';

import { applyMigrations } from './migrations.js';
import { DB_NAME, DB_VERSION, STORES, type AnnotaurDbSchema, type MetaRecord } from './schema.js';
import { withStorageError } from './errors.js';

let cachedDb: Promise<IDBPDatabase<AnnotaurDbSchema>> | null = null;

const metaRecord = <Key extends MetaRecord['key']>(key: Key, value: unknown): MetaRecord => ({
  key,
  value,
});

const ensureMetaRecords = async (db: IDBPDatabase<AnnotaurDbSchema>): Promise<void> => {
  const tx = db.transaction(STORES.meta, 'readwrite');
  const store = tx.objectStore(STORES.meta);
  const schemaVersion = await store.get('schemaVersion');
  if (schemaVersion === undefined) {
    await store.put(metaRecord('schemaVersion', DB_VERSION));
  }

  const deviceId = await store.get('deviceId');
  if (deviceId === undefined) {
    await store.put(metaRecord('deviceId', globalThis.crypto.randomUUID()));
  }

  const lastSyncedAt = await store.get('lastSyncedAt');
  if (lastSyncedAt === undefined) {
    await store.put(metaRecord('lastSyncedAt', null));
  }

  await tx.done;
};

export const openDb = async (): Promise<IDBPDatabase<AnnotaurDbSchema>> =>
  withStorageError('open', async () => {
    const db = await openDB<AnnotaurDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(database, oldVersion, newVersion, transaction) {
        void applyMigrations(database, oldVersion, newVersion, transaction);
      },
    });

    db.addEventListener('versionchange', () => {
      db.close();
      if (cachedDb !== null) {
        cachedDb = null;
      }
    });

    await ensureMetaRecords(db);
    return db;
  });

export const getDb = (): Promise<IDBPDatabase<AnnotaurDbSchema>> => {
  cachedDb ??= openDb();
  return cachedDb;
};

export const getDeviceId = async (db: IDBPDatabase<AnnotaurDbSchema>): Promise<string> =>
  withStorageError('meta.getDeviceId', async () => {
    const record = await db.get(STORES.meta, 'deviceId');
    if (typeof record?.value !== 'string') {
      throw new Error('deviceId meta record is missing or invalid');
    }
    return record.value;
  });

export const closeDb = (db: IDBPDatabase<AnnotaurDbSchema>): void => {
  db.close();
  if (cachedDb !== null) {
    cachedDb = null;
  }
};
