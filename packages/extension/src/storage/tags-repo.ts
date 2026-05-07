import { newTagId, nowIso, type Tag, type TagId } from '@shared/index.js';
import type { IDBPDatabase } from 'idb';

import { getDb } from './db.js';
import { withStorageError } from './errors.js';
import { fromStored, STORES, toStored, type AnnotaurDbSchema } from './schema.js';

export class TagsRepository {
  constructor(private readonly dbOverride?: IDBPDatabase<AnnotaurDbSchema>) {}

  private async database(): Promise<IDBPDatabase<AnnotaurDbSchema>> {
    return this.dbOverride ?? getDb();
  }

  async upsert(tag: Omit<Tag, 'id' | 'createdAt'> & { readonly id?: TagId }): Promise<Tag> {
    return withStorageError('tags.upsert', async () => {
      const db = await this.database();
      const tx = db.transaction(STORES.tags, 'readwrite');
      const existing = await tx.store.index('by_name').get(tag.name);
      if (existing !== undefined) {
        const updated: Tag =
          tag.color === undefined
            ? { id: existing.id, name: existing.name, createdAt: existing.createdAt }
            : { ...existing, color: tag.color };
        await tx.store.put(updated);
        await tx.done;
        return updated;
      }

      const created: Tag =
        tag.color === undefined
          ? { id: tag.id ?? newTagId(), name: tag.name, createdAt: nowIso() }
          : { id: tag.id ?? newTagId(), name: tag.name, color: tag.color, createdAt: nowIso() };
      await tx.store.put(created);
      await tx.done;
      return created;
    });
  }

  async list(): Promise<Tag[]> {
    return withStorageError('tags.list', async () => {
      const db = await this.database();
      return db.getAll(STORES.tags);
    });
  }

  async get(id: TagId): Promise<Tag | null> {
    return withStorageError('tags.get', async () => {
      const db = await this.database();
      return (await db.get(STORES.tags, id)) ?? null;
    });
  }

  async delete(id: TagId): Promise<void> {
    return withStorageError('tags.delete', async () => {
      const db = await this.database();
      const tx = db.transaction([STORES.tags, STORES.annotations], 'readwrite');
      await tx.objectStore(STORES.tags).delete(id);

      const annotationsStore = tx.objectStore(STORES.annotations);
      const tagged = await annotationsStore.index('by_tag').getAll(id);
      for (const stored of tagged) {
        const annotation = fromStored(stored);
        const tags = annotation.tags.filter((tagId) => tagId !== id);
        await annotationsStore.put(toStored({ ...annotation, tags }));
      }

      await tx.done;
    });
  }

  async clear(): Promise<void> {
    return withStorageError('tags.clear', async () => {
      const db = await this.database();
      await db.clear(STORES.tags);
    });
  }
}
