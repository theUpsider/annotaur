export {
  AnnotationsRepository,
  fromStoredAnnotation,
  toStoredAnnotation,
} from './annotations-repo.js';
export type { SearchByTextOptions } from './annotations-repo.js';
export { closeDb, getDb, getDeviceId, openDb } from './db.js';
export { DocumentsRepository } from './documents-repo.js';
export { applyMigrations, migrations } from './migrations.js';
export type { Migration, MigrationTransaction } from './migrations.js';
export { MetaRepository } from './meta-repo.js';
export { DB_NAME, DB_VERSION, STORES, fromStored, toStored } from './schema.js';
export type {
  AnnotaurDbSchema,
  MetaRecord,
  StoredAnnotation,
  StoredRecoverySnapshot,
  StoredSyncResourceKind,
  StoredSyncResourceState,
} from './schema.js';
export { TagsRepository } from './tags-repo.js';
