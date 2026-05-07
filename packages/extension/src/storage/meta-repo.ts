import type { AnnotationColor, Iso8601 } from '@shared/index.js';
import type { IDBPDatabase } from 'idb';

import { getDb, getDeviceId as getDbDeviceId } from './db.js';
import { withStorageError } from './errors.js';
import { STORES, type AnnotaurDbSchema } from './schema.js';

export class MetaRepository {
  constructor(private readonly dbOverride?: IDBPDatabase<AnnotaurDbSchema>) {}

  private async database(): Promise<IDBPDatabase<AnnotaurDbSchema>> {
    return this.dbOverride ?? getDb();
  }

  async getDeviceId(): Promise<string> {
    const db = await this.database();
    return getDbDeviceId(db);
  }

  async getSchemaVersion(): Promise<number> {
    return withStorageError('meta.getSchemaVersion', async () => {
      const db = await this.database();
      const record = await db.get(STORES.meta, 'schemaVersion');
      if (typeof record?.value !== 'number') {
        throw new Error('schemaVersion meta record is missing or invalid');
      }
      return record.value;
    });
  }

  async getLastSyncedAt(): Promise<Iso8601 | null> {
    return withStorageError('meta.getLastSyncedAt', async () => {
      const db = await this.database();
      const record = await db.get(STORES.meta, 'lastSyncedAt');
      if (record === undefined || record.value === null || typeof record.value === 'string') {
        return (record?.value ?? null) as Iso8601 | null;
      }
      throw new Error('lastSyncedAt meta record is invalid');
    });
  }

  async setLastSyncedAt(at: Iso8601): Promise<void> {
    return withStorageError('meta.setLastSyncedAt', async () => {
      const db = await this.database();
      await db.put(STORES.meta, { key: 'lastSyncedAt', value: at });
    });
  }

  async getSyncIntervalMinutes(): Promise<number | null> {
    return withStorageError('meta.getSyncIntervalMinutes', async () => {
      const db = await this.database();
      const record = await db.get(STORES.meta, 'syncIntervalMinutes');
      if (record === undefined) {
        return null;
      }
      if (typeof record.value === 'number') {
        return record.value;
      }
      throw new Error('syncIntervalMinutes meta record is invalid');
    });
  }

  async setSyncIntervalMinutes(minutes: number): Promise<void> {
    return withStorageError('meta.setSyncIntervalMinutes', async () => {
      const db = await this.database();
      await db.put(STORES.meta, { key: 'syncIntervalMinutes', value: minutes });
    });
  }

  async getDefaultColor(): Promise<AnnotationColor | null> {
    return withStorageError('meta.getDefaultColor', async () => {
      const db = await this.database();
      const record = await db.get(STORES.meta, 'defaultColor');
      if (record === undefined) {
        return null;
      }
      if (isAnnotationColor(record.value)) {
        return record.value;
      }
      throw new Error('defaultColor meta record is invalid');
    });
  }

  async setDefaultColor(color: AnnotationColor): Promise<void> {
    return withStorageError('meta.setDefaultColor', async () => {
      const db = await this.database();
      await db.put(STORES.meta, { key: 'defaultColor', value: color });
    });
  }
}

const isAnnotationColor = (value: unknown): value is AnnotationColor =>
  value === 'yellow' ||
  value === 'red' ||
  value === 'green' ||
  value === 'blue' ||
  value === 'orange' ||
  value === 'purple';
