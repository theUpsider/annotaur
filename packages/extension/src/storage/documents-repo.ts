import {
  canonicalizeUrl,
  newDocumentId,
  nowIso,
  type DocumentId,
  type DocumentRef,
} from '@shared/index.js';
import type { IDBPDatabase } from 'idb';

import { getDb } from './db.js';
import { withStorageError } from './errors.js';
import { STORES, type AnnotaurDbSchema } from './schema.js';

export class DocumentsRepository {
  constructor(private readonly dbOverride?: IDBPDatabase<AnnotaurDbSchema>) {}

  private async database(): Promise<IDBPDatabase<AnnotaurDbSchema>> {
    return this.dbOverride ?? getDb();
  }

  async upsertByUrl(url: string, title: string): Promise<DocumentRef> {
    return withStorageError('documents.upsertByUrl', async () => {
      const db = await this.database();
      const canonicalUrl = canonicalizeUrl(url);
      const tx = db.transaction(STORES.documents, 'readwrite');
      const byCanonicalUrl = tx.store.index('by_canonicalUrl');
      const existing = await byCanonicalUrl.get(canonicalUrl);

      if (existing !== undefined) {
        const updated: DocumentRef = { ...existing, title, updatedAt: nowIso() };
        await tx.store.put(updated);
        await tx.done;
        return updated;
      }

      const createdAt = nowIso();
      const created: DocumentRef = {
        id: newDocumentId(),
        url,
        canonicalUrl,
        title,
        createdAt,
        updatedAt: createdAt,
      };
      await tx.store.put(created);
      await tx.done;
      return created;
    });
  }

  async get(id: DocumentId): Promise<DocumentRef | null> {
    return withStorageError('documents.get', async () => {
      const db = await this.database();
      return (await db.get(STORES.documents, id)) ?? null;
    });
  }

  async put(document: DocumentRef): Promise<void> {
    return withStorageError('documents.put', async () => {
      const db = await this.database();
      await db.put(STORES.documents, document);
    });
  }

  async findByCanonicalUrl(canonicalUrl: string): Promise<DocumentRef | null> {
    return withStorageError('documents.findByCanonicalUrl', async () => {
      const db = await this.database();
      return (await db.getFromIndex(STORES.documents, 'by_canonicalUrl', canonicalUrl)) ?? null;
    });
  }

  async listAll(): Promise<DocumentRef[]> {
    return withStorageError('documents.listAll', async () => {
      const db = await this.database();
      return db.getAll(STORES.documents);
    });
  }

  async clear(): Promise<void> {
    return withStorageError('documents.clear', async () => {
      const db = await this.database();
      await db.clear(STORES.documents);
    });
  }
}
