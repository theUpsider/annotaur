// @requirement FR-034 FR-055 FR-061

import type { IDBPDatabase } from 'idb';

import { getDb } from '@/storage/db.js';
import { withStorageError } from '@/storage/errors.js';
import { STORES, type AnnotaurDbSchema, type StoredSyncResourceState } from '@/storage/schema.js';

import { pathForKind } from '../paths.js';

export type SyncResourceKind = 'annotation' | 'document' | 'tombstone';

export type SyncConflictState = {
  readonly remoteEtag: string;
  readonly remoteUpdatedAt: number;
  readonly detectedAt: number;
  readonly remoteSnapshot?: unknown;
};

export type SyncResourceState = {
  readonly id: string;
  readonly kind: SyncResourceKind;
  readonly remoteEtag?: string;
  readonly remotePath: string;
  readonly localUpdatedAt: number;
  readonly lastPushedAt?: number;
  readonly lastPulledAt?: number;
  readonly dirty: boolean;
  readonly remoteDeleted?: boolean;
  readonly conflict?: SyncConflictState;
};

export interface SyncMetadataRepository {
  getAll(): Promise<SyncResourceState[]>;
  get(id: string): Promise<SyncResourceState | undefined>;
  upsert(state: SyncResourceState): Promise<void>;
  remove(id: string): Promise<void>;
  markDirty(id: string, kind: SyncResourceKind, updatedAt: number): Promise<void>;
  recordConflict(
    state: Omit<SyncResourceState, 'conflict'> & { readonly conflict: SyncConflictState },
  ): Promise<void>;
  listDirty(): Promise<SyncResourceState[]>;
  listConflicts(): Promise<SyncResourceState[]>;
}

export class IndexedDbSyncMetadataRepository implements SyncMetadataRepository {
  constructor(private readonly dbOverride?: IDBPDatabase<AnnotaurDbSchema>) {}

  // Decision: sync metadata lives in the existing Annotaur IndexedDB so interrupted runs can resume without a second persistence root.

  async getAll(): Promise<SyncResourceState[]> {
    return withStorageError('syncMetadata.getAll', async () => {
      const db = await this.database();
      return (await db.getAll(STORES.syncMetadata)).map(fromStoredState);
    });
  }

  async get(id: string): Promise<SyncResourceState | undefined> {
    return withStorageError('syncMetadata.get', async () => {
      const db = await this.database();
      const stored = await db.get(STORES.syncMetadata, id);
      return stored === undefined ? undefined : fromStoredState(stored);
    });
  }

  async upsert(state: SyncResourceState): Promise<void> {
    return withStorageError('syncMetadata.upsert', async () => {
      assertState(state);
      const db = await this.database();
      await db.put(STORES.syncMetadata, toStoredState(state));
    });
  }

  async remove(id: string): Promise<void> {
    return withStorageError('syncMetadata.remove', async () => {
      const db = await this.database();
      await db.delete(STORES.syncMetadata, id);
    });
  }

  async markDirty(id: string, kind: SyncResourceKind, updatedAt: number): Promise<void> {
    return withStorageError('syncMetadata.markDirty', async () => {
      // Decision: dirty marking is monotonic for localUpdatedAt; stale UI events cannot move sync cursors backward.
      const db = await this.database();
      const tx = db.transaction(STORES.syncMetadata, 'readwrite');
      const existing = await tx.store.get(id);
      const previous = existing === undefined ? undefined : fromStoredState(existing);
      const next: SyncResourceState = {
        id,
        kind,
        remotePath: previous?.remotePath ?? pathForKind(kind, id),
        localUpdatedAt: Math.max(previous?.localUpdatedAt ?? 0, updatedAt),
        dirty: true,
        ...(previous?.remoteEtag === undefined ? {} : { remoteEtag: previous.remoteEtag }),
        ...(previous?.lastPushedAt === undefined ? {} : { lastPushedAt: previous.lastPushedAt }),
        ...(previous?.lastPulledAt === undefined ? {} : { lastPulledAt: previous.lastPulledAt }),
        ...(previous?.remoteDeleted === undefined ? {} : { remoteDeleted: previous.remoteDeleted }),
        ...(previous?.conflict === undefined ? {} : { conflict: previous.conflict }),
      };
      await tx.store.put(toStoredState(next));
      await tx.done;
    });
  }

  async recordConflict(
    state: Omit<SyncResourceState, 'conflict'> & { readonly conflict: SyncConflictState },
  ): Promise<void> {
    return withStorageError('syncMetadata.recordConflict', async () => {
      // Decision: remote snapshots are embedded in the conflict payload to avoid a migration and keep conflict review session-persistent.
      await this.upsert(state);
    });
  }

  async listDirty(): Promise<SyncResourceState[]> {
    return withStorageError('syncMetadata.listDirty', async () => {
      const states = await this.getAll();
      return states.filter((state) => state.dirty);
    });
  }

  async listConflicts(): Promise<SyncResourceState[]> {
    return withStorageError('syncMetadata.listConflicts', async () => {
      // Decision: conflict rows are filtered in-process because absent nested-index keys are inconsistently indexed across IDB implementations.
      const states = await this.getAll();
      return states.filter((state) => state.conflict !== undefined);
    });
  }

  private async database(): Promise<IDBPDatabase<AnnotaurDbSchema>> {
    return this.dbOverride ?? getDb();
  }
}

export const createSyncMetadataRepository = (
  db?: IDBPDatabase<AnnotaurDbSchema>,
): SyncMetadataRepository => new IndexedDbSyncMetadataRepository(db);

const toStoredState = (state: SyncResourceState): StoredSyncResourceState => ({
  id: state.id,
  kind: state.kind,
  remotePath: state.remotePath,
  localUpdatedAt: state.localUpdatedAt,
  dirty: state.dirty,
  ...(state.remoteEtag === undefined ? {} : { remoteEtag: state.remoteEtag }),
  ...(state.lastPushedAt === undefined ? {} : { lastPushedAt: state.lastPushedAt }),
  ...(state.lastPulledAt === undefined ? {} : { lastPulledAt: state.lastPulledAt }),
  ...(state.remoteDeleted === undefined ? {} : { remoteDeleted: state.remoteDeleted }),
  ...(state.conflict === undefined ? {} : { conflict: state.conflict }),
});

const fromStoredState = (state: StoredSyncResourceState): SyncResourceState => ({
  id: state.id,
  kind: state.kind,
  remotePath: state.remotePath,
  localUpdatedAt: state.localUpdatedAt,
  dirty: state.dirty,
  ...(state.remoteEtag === undefined ? {} : { remoteEtag: state.remoteEtag }),
  ...(state.lastPushedAt === undefined ? {} : { lastPushedAt: state.lastPushedAt }),
  ...(state.lastPulledAt === undefined ? {} : { lastPulledAt: state.lastPulledAt }),
  ...(state.remoteDeleted === undefined ? {} : { remoteDeleted: state.remoteDeleted }),
  ...(state.conflict === undefined ? {} : { conflict: state.conflict }),
});

const assertState = (state: SyncResourceState): void => {
  if (state.id.trim().length === 0) {
    throw new Error('Sync metadata id is required');
  }
  if (state.remotePath.trim().length === 0) {
    throw new Error('Sync metadata remotePath is required');
  }
  if (!Number.isFinite(state.localUpdatedAt)) {
    throw new Error('Sync metadata localUpdatedAt must be finite');
  }
};
