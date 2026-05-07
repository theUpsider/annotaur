import type { IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';

import { DB_VERSION, STORES, type AnnotaurDbSchema } from './schema.js';

export type MigrationTransaction = IDBPTransaction<
  AnnotaurDbSchema,
  StoreNames<AnnotaurDbSchema>[],
  'versionchange'
>;

export type Migration = (
  db: IDBPDatabase<AnnotaurDbSchema>,
  oldVersion: number,
  transaction: MigrationTransaction,
) => void | Promise<void>;

const createV1Schema: Migration = (db) => {
  const annotations = db.createObjectStore(STORES.annotations, { keyPath: 'id' });
  annotations.createIndex('by_document', 'documentId');
  annotations.createIndex('by_document_active', ['documentId', 'isActive']);
  annotations.createIndex('by_updatedAt', 'updatedAt');
  annotations.createIndex('by_tag', 'tags', { multiEntry: true });
  annotations.createIndex('by_color', 'color');
  annotations.createIndex('by_kind', 'kind');

  const documents = db.createObjectStore(STORES.documents, { keyPath: 'id' });
  documents.createIndex('by_canonicalUrl', 'canonicalUrl', { unique: true });
  documents.createIndex('by_updatedAt', 'updatedAt');

  const tags = db.createObjectStore(STORES.tags, { keyPath: 'id' });
  tags.createIndex('by_name', 'name', { unique: true });

  db.createObjectStore(STORES.meta, { keyPath: 'key' });
};

const createV2SyncMetadataStore: Migration = (db) => {
  if (db.objectStoreNames.contains(STORES.syncMetadata)) {
    return;
  }
  const syncMetadata = db.createObjectStore(STORES.syncMetadata, { keyPath: 'id' });
  void syncMetadata;
};

const createV3RecoverySnapshotsStore: Migration = (db) => {
  if (db.objectStoreNames.contains(STORES.recoverySnapshots)) {
    return;
  }
  const recoverySnapshots = db.createObjectStore(STORES.recoverySnapshots, { keyPath: 'id' });
  recoverySnapshots.createIndex('by_createdAt', 'createdAt');
};

export const migrations: readonly (Migration | undefined)[] = [
  undefined,
  createV1Schema,
  createV2SyncMetadataStore,
  createV3RecoverySnapshotsStore,
];

export const applyMigrations = async (
  db: IDBPDatabase<AnnotaurDbSchema>,
  oldVersion: number,
  newVersion: number | null,
  transaction: MigrationTransaction,
): Promise<void> => {
  const targetVersion = newVersion ?? DB_VERSION;

  for (let version = oldVersion + 1; version <= targetVersion; version += 1) {
    const migration = migrations[version];
    if (migration === undefined) {
      throw new Error(`Missing IndexedDB migration for version ${version}`);
    }
    await migration(db, oldVersion, transaction);
  }
};
