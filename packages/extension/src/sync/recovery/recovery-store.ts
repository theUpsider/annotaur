// @requirement FR-176 FR-177 NFR-078

import type { IDBPDatabase, IDBPObjectStore } from 'idb';

import { getDb } from '@/storage/db.js';
import { withStorageError } from '@/storage/errors.js';
import { STORES, type AnnotaurDbSchema, type StoredRecoverySnapshot } from '@/storage/schema.js';

import {
  RECOVERY_SNAPSHOT_CAPACITY,
  type RecoverySnapshot,
  type RecoverySnapshotRecordInput,
} from './types.js';

export class RecoveryStore {
  constructor(
    private readonly dbOverride?: IDBPDatabase<AnnotaurDbSchema>,
    private readonly capacity = RECOVERY_SNAPSHOT_CAPACITY,
    private readonly now = (): number => Date.now(),
  ) {}

  private async database(): Promise<IDBPDatabase<AnnotaurDbSchema>> {
    return this.dbOverride ?? getDb();
  }

  async record(input: RecoverySnapshotRecordInput): Promise<RecoverySnapshot> {
    return withStorageError('recovery.record', async () => {
      const db = await this.database();
      const snapshot: RecoverySnapshot = {
        id: createSnapshotId(input.createdAt ?? this.now()),
        createdAt: input.createdAt ?? this.now(),
        reason: input.reason,
        annotations: [...input.annotations],
        documents: [...input.documents],
        tags: [...input.tags],
        sizeBytes: input.sizeBytes ?? computeSnapshotSize(input),
      };
      const tx = db.transaction(STORES.recoverySnapshots, 'readwrite');
      await tx.store.put(toStored(snapshot));
      await evictOverflow(tx.store, this.capacity);
      await tx.done;
      return snapshot;
    });
  }

  async list(): Promise<readonly RecoverySnapshot[]> {
    return withStorageError('recovery.list', async () => {
      const db = await this.database();
      const snapshots = await db.getAllFromIndex(STORES.recoverySnapshots, 'by_createdAt');
      return snapshots.map(fromStored).sort(newestFirst);
    });
  }

  async get(id: string): Promise<RecoverySnapshot | null> {
    return withStorageError('recovery.get', async () => {
      const db = await this.database();
      const snapshot = await db.get(STORES.recoverySnapshots, id);
      return snapshot === undefined ? null : fromStored(snapshot);
    });
  }

  async delete(id: string): Promise<boolean> {
    return withStorageError('recovery.delete', async () => {
      const db = await this.database();
      const existing = await db.get(STORES.recoverySnapshots, id);
      if (existing === undefined) return false;
      await db.delete(STORES.recoverySnapshots, id);
      return true;
    });
  }

  async clear(): Promise<void> {
    return withStorageError('recovery.clear', async () => {
      const db = await this.database();
      await db.clear(STORES.recoverySnapshots);
    });
  }

  async count(): Promise<number> {
    return withStorageError('recovery.count', async () => {
      const db = await this.database();
      return db.count(STORES.recoverySnapshots);
    });
  }

  async has(id: string): Promise<boolean> {
    return (await this.get(id)) !== null;
  }

  async latest(): Promise<RecoverySnapshot | null> {
    const snapshots = await this.list();
    return snapshots[0] ?? null;
  }

  async enforceCapacity(): Promise<readonly string[]> {
    return withStorageError('recovery.enforceCapacity', async () => {
      const db = await this.database();
      const tx = db.transaction(STORES.recoverySnapshots, 'readwrite');
      const deleted = await evictOverflow(tx.store, this.capacity);
      await tx.done;
      return deleted;
    });
  }

  async exportIndex(): Promise<readonly RecoveryStoreIndexEntry[]> {
    const snapshots = await this.list();
    return snapshots.map((snapshot) => ({
      id: snapshot.id,
      createdAt: snapshot.createdAt,
      reason: snapshot.reason,
      sizeBytes: snapshot.sizeBytes,
      annotations: snapshot.annotations.length,
      documents: snapshot.documents.length,
      tags: snapshot.tags.length,
    }));
  }
}

export interface RecoveryStoreIndexEntry {
  readonly id: string;
  readonly createdAt: number;
  readonly reason: RecoverySnapshot['reason'];
  readonly sizeBytes: number;
  readonly annotations: number;
  readonly documents: number;
  readonly tags: number;
}

type RecoveryObjectStore = IDBPObjectStore<
  AnnotaurDbSchema,
  ['recoverySnapshots'],
  'recoverySnapshots',
  'readwrite'
>;

const evictOverflow = async (
  store: RecoveryObjectStore,
  capacity: number,
): Promise<readonly string[]> => {
  const all = await store.getAll();
  if (all.length <= capacity) return [];
  const ordered = all.sort(
    (left: StoredRecoverySnapshot, right: StoredRecoverySnapshot) =>
      left.createdAt - right.createdAt || left.id.localeCompare(right.id),
  );
  const excess = ordered.slice(0, Math.max(0, ordered.length - capacity));
  for (const snapshot of excess) await store.delete(snapshot.id);
  return excess.map((snapshot) => snapshot.id);
};

const toStored = (snapshot: RecoverySnapshot): StoredRecoverySnapshot => ({
  id: snapshot.id,
  createdAt: snapshot.createdAt,
  reason: snapshot.reason,
  annotations: snapshot.annotations,
  documents: snapshot.documents,
  tags: snapshot.tags,
  sizeBytes: snapshot.sizeBytes,
});

const fromStored = (snapshot: StoredRecoverySnapshot): RecoverySnapshot => ({
  id: snapshot.id,
  createdAt: snapshot.createdAt,
  reason: snapshot.reason,
  annotations: snapshot.annotations,
  documents: snapshot.documents,
  tags: snapshot.tags,
  sizeBytes: snapshot.sizeBytes,
});

const newestFirst = (left: RecoverySnapshot, right: RecoverySnapshot): number =>
  right.createdAt - left.createdAt || right.id.localeCompare(left.id);

export const computeSnapshotSize = (input: {
  readonly annotations: readonly unknown[];
  readonly documents: readonly unknown[];
  readonly tags: readonly unknown[];
}): number => new TextEncoder().encode(JSON.stringify(input)).byteLength;

export const isRecoverySnapshot = (value: unknown): value is RecoverySnapshot => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Partial<RecoverySnapshot>;
  return (
    typeof record.id === 'string' &&
    typeof record.createdAt === 'number' &&
    (record.reason === 'pre-push' || record.reason === 'manual') &&
    Array.isArray(record.annotations) &&
    Array.isArray(record.documents) &&
    Array.isArray(record.tags) &&
    typeof record.sizeBytes === 'number'
  );
};

export const recoveryStoreSortNewestFirst = (
  snapshots: readonly RecoverySnapshot[],
): readonly RecoverySnapshot[] => [...snapshots].sort(newestFirst);

const createSnapshotId = (timestamp: number): string => {
  const time = Math.max(0, Math.floor(timestamp)).toString(32).padStart(10, '0');
  const random = randomBase32(16);
  return `rec_${time}${random}`;
};

const randomBase32 = (length: number): string => {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
};

export const RECOVERY_CAPACITY = RECOVERY_SNAPSHOT_CAPACITY;
