import {
  nowIso,
  softDeleteAnnotation,
  type Annotation,
  type AnnotationColor,
  type AnnotationId,
  type AnnotationKind,
  type DocumentId,
  type TagId,
} from '@shared/index.js';
import type { IDBPDatabase } from 'idb';

import { getDb } from './db.js';
import { withStorageError } from './errors.js';
import {
  fromStored,
  STORES,
  toStored,
  type AnnotaurDbSchema,
  type StoredAnnotation,
} from './schema.js';

export interface SearchByTextOptions {
  readonly documentId?: DocumentId;
  readonly tagIds?: readonly TagId[];
  readonly color?: AnnotationColor;
  readonly kind?: AnnotationKind;
  readonly limit?: number;
}

export class AnnotationsRepository {
  constructor(private readonly dbOverride?: IDBPDatabase<AnnotaurDbSchema>) {}

  private async database(): Promise<IDBPDatabase<AnnotaurDbSchema>> {
    return this.dbOverride ?? getDb();
  }

  async list(
    documentId: DocumentId,
    opts: { readonly includeDeleted?: boolean } = {},
  ): Promise<Annotation[]> {
    return withStorageError('annotations.list', async () => {
      const db = await this.database();
      const stored =
        opts.includeDeleted === true
          ? await db.getAllFromIndex(STORES.annotations, 'by_document', documentId)
          : await db.getAllFromIndex(STORES.annotations, 'by_document_active', [documentId, 1]);
      return stored.map(fromStored);
    });
  }

  async listAll(opts: { readonly includeDeleted?: boolean } = {}): Promise<Annotation[]> {
    return withStorageError('annotations.listAll', async () => {
      const db = await this.database();
      const stored = await db.getAll(STORES.annotations);
      return stored
        .map(fromStored)
        .filter((annotation) => opts.includeDeleted === true || annotation.deletedAt === null);
    });
  }

  async get(id: AnnotationId): Promise<Annotation | null> {
    return withStorageError('annotations.get', async () => {
      const db = await this.database();
      const stored = await db.get(STORES.annotations, id);
      return stored === undefined ? null : fromStored(stored);
    });
  }

  async put(annotation: Annotation): Promise<void> {
    return withStorageError('annotations.put', async () => {
      const db = await this.database();
      await db.put(STORES.annotations, toStored(annotation));
    });
  }

  async delete(id: AnnotationId): Promise<Annotation> {
    return withStorageError('annotations.delete', async () => {
      const db = await this.database();
      const tx = db.transaction(STORES.annotations, 'readwrite');
      const existing = await tx.store.get(id);
      if (existing === undefined) {
        throw new Error(`Annotation not found: ${id}`);
      }
      const deleted = softDeleteAnnotation(fromStored(existing), nowIso());
      await tx.store.put(toStored(deleted));
      await tx.done;
      return deleted;
    });
  }

  async hardDelete(id: AnnotationId): Promise<void> {
    return withStorageError('annotations.hardDelete', async () => {
      const db = await this.database();
      await db.delete(STORES.annotations, id);
    });
  }

  async searchByText(query: string, opts: SearchByTextOptions = {}): Promise<Annotation[]> {
    return withStorageError('annotations.searchByText', async () => {
      const db = await this.database();
      const normalizedQuery = query.trim().toLocaleLowerCase();
      if (normalizedQuery.length === 0) {
        return [];
      }

      const source =
        opts.documentId === undefined
          ? await db.getAll(STORES.annotations)
          : await db.getAllFromIndex(STORES.annotations, 'by_document', opts.documentId);

      const tagFilter = new Set(opts.tagIds ?? []);
      const limit = opts.limit ?? Number.POSITIVE_INFINITY;
      const results: Annotation[] = [];

      for (const stored of source) {
        const annotation = fromStored(stored);
        if (!matchesSearch(annotation, normalizedQuery, tagFilter, opts)) {
          continue;
        }
        results.push(annotation);
        if (results.length >= limit) {
          break;
        }
      }

      return results;
    });
  }

  async bulkPut(annotations: readonly Annotation[]): Promise<void> {
    return withStorageError('annotations.bulkPut', async () => {
      const db = await this.database();
      const tx = db.transaction(STORES.annotations, 'readwrite');
      try {
        for (const annotation of annotations) {
          await tx.store.put(toStored(annotation));
        }
      } catch (error) {
        tx.abort();
        await tx.done.catch(() => undefined);
        throw error;
      }
      await tx.done;
    });
  }

  async clear(): Promise<void> {
    return withStorageError('annotations.clear', async () => {
      const db = await this.database();
      await db.clear(STORES.annotations);
    });
  }
}

const matchesSearch = (
  annotation: Annotation,
  normalizedQuery: string,
  tagFilter: ReadonlySet<TagId>,
  opts: SearchByTextOptions,
): boolean => {
  if (annotation.deletedAt !== null) {
    return false;
  }
  if (opts.color !== undefined && annotation.color !== opts.color) {
    return false;
  }
  if (opts.kind !== undefined && annotation.kind !== opts.kind) {
    return false;
  }
  if (tagFilter.size > 0 && !annotation.tags.some((tag) => tagFilter.has(tag))) {
    return false;
  }

  const haystack = `${annotation.selectedText} ${annotation.note}`.toLocaleLowerCase();
  return haystack.includes(normalizedQuery);
};

export const toStoredAnnotation = (annotation: Annotation): StoredAnnotation =>
  toStored(annotation);
export const fromStoredAnnotation = (annotation: StoredAnnotation): Annotation =>
  fromStored(annotation);
