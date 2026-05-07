// Decision: search delegates to the storage repository's case-insensitive substring match over selectedText OR note, with optional tag/color/kind/document filters.

import {
  canonicalizeUrl,
  createAnnotation,
  DomainError,
  isAnnotationColor,
  isAnnotationKind,
  isValidAnchorBundle,
  newAnnotationId,
  nowIso,
  updateAnnotation,
  type AnchorBundle,
  type AnnotaurError,
  type Annotation,
  type AnnotationColor,
  type AnnotationId,
  type AnnotationKind,
  type AnnotationPatch,
  type DocumentId,
  type Iso8601,
  type TagId,
} from '@shared/index.js';

import type {
  AnnotationsRepository,
  DocumentsRepository,
  SearchByTextOptions,
  TagsRepository,
} from '@/storage/index.js';

import type { AnnotationEventEmitter } from './events.js';

export interface CreateAnnotationFromUiInput {
  readonly url: string;
  readonly title: string;
  readonly selectedText: string;
  readonly anchors: AnchorBundle;
  readonly kind?: AnnotationKind;
  readonly color?: AnnotationColor;
  readonly note?: string;
  readonly tags?: readonly TagId[];
}

export type SearchFilters = SearchByTextOptions;

export type AnnotationMutationOrigin = 'user' | 'sync' | 'undo' | 'redo';

export interface AnnotationMutationOptions {
  readonly origin?: AnnotationMutationOrigin;
}

export interface AnnotationsServiceDeps {
  readonly annotations: AnnotationsRepository;
  readonly documents: DocumentsRepository;
  readonly tags: TagsRepository;
  readonly events: AnnotationEventEmitter;
  readonly now?: () => Iso8601;
  readonly newId?: () => AnnotationId;
}

export class AnnotationsService {
  constructor(private readonly deps: AnnotationsServiceDeps) {}

  list(
    documentId: DocumentId,
    opts: { readonly includeDeleted?: boolean } = {},
  ): Promise<Annotation[]> {
    return this.withDomainError('list', () => this.deps.annotations.list(documentId, opts));
  }

  listAll(opts: { readonly includeDeleted?: boolean } = {}): Promise<Annotation[]> {
    return this.withDomainError('listAll', () => this.deps.annotations.listAll(opts));
  }

  async listByUrl(
    url: string,
    opts: { readonly includeDeleted?: boolean } = {},
  ): Promise<Annotation[]> {
    return this.withDomainError('listByUrl', async () => {
      const canonicalUrl = this.canonicalUrl(url);
      const document = await this.deps.documents.findByCanonicalUrl(canonicalUrl);
      return document === null ? [] : this.deps.annotations.list(document.id, opts);
    });
  }

  async create(
    input: CreateAnnotationFromUiInput,
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation> {
    return this.withDomainError('create', async () => {
      this.validateCreateInput(input);
      await this.ensureTags(input.tags ?? []);
      const document = await this.deps.documents.upsertByUrl(input.url, input.title);
      const timestamp = this.now();
      const created: Annotation = {
        ...createAnnotation({
          documentId: document.id,
          selectedText: input.selectedText,
          anchors: input.anchors,
          ...(input.kind === undefined ? {} : { kind: input.kind }),
          ...(input.color === undefined ? {} : { color: input.color }),
          ...(input.note === undefined ? {} : { note: input.note }),
          ...(input.tags === undefined ? {} : { tags: input.tags }),
        }),
        id: this.newId(),
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      await this.deps.annotations.put(created);
      this.deps.events.emit({
        type: 'annotation.created',
        annotation: created,
        origin: origin(options),
      });
      return created;
    });
  }

  async update(
    id: AnnotationId,
    patch: AnnotationPatch,
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation> {
    return this.withDomainError('update', async () => {
      this.validatePatch(patch);
      if (patch.tags !== undefined) {
        await this.ensureTags(patch.tags);
      }
      const previous = await this.requireAnnotation(id);
      const updated: Annotation = { ...updateAnnotation(previous, patch), updatedAt: this.now() };
      await this.deps.annotations.put(updated);
      this.deps.events.emit({
        type: 'annotation.updated',
        annotation: updated,
        origin: origin(options),
      });
      return updated;
    });
  }

  async softDelete(id: AnnotationId, options: AnnotationMutationOptions = {}): Promise<Annotation> {
    return this.withDomainError('softDelete', async () => {
      const deleted = await this.deps.annotations.delete(id);
      this.deps.events.emit({
        type: 'annotation.deleted',
        id: deleted.id,
        documentId: deleted.documentId,
        annotation: deleted,
        origin: origin(options),
      });
      return deleted;
    });
  }

  async bulkDelete(
    ids: readonly AnnotationId[],
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation[]> {
    return this.withDomainError('bulkDelete', async () => {
      const deleted: Annotation[] = [];
      for (const id of ids) {
        deleted.push(await this.softDelete(id, options));
      }
      this.deps.events.emit({
        type: 'annotation.bulkDeleted',
        annotations: deleted,
        origin: origin(options),
      });
      return deleted;
    });
  }

  async restore(id: AnnotationId, options: AnnotationMutationOptions = {}): Promise<Annotation> {
    return this.withDomainError('restore', async () => {
      const previous = await this.requireAnnotation(id);
      const restored: Annotation = {
        ...previous,
        deletedAt: null,
        revision: previous.revision + 1,
        updatedAt: this.now(),
      };
      await this.deps.annotations.put(restored);
      this.deps.events.emit({
        type: 'annotation.updated',
        annotation: restored,
        origin: origin(options),
      });
      return restored;
    });
  }

  async restoreSnapshot(
    annotation: Annotation,
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation> {
    return this.withDomainError('restoreSnapshot', async () => {
      this.validatePatch(annotation);
      await this.ensureTags(annotation.tags);
      await this.deps.annotations.put(annotation);
      this.deps.events.emit({ type: 'annotation.updated', annotation, origin: origin(options) });
      return annotation;
    });
  }

  search(query: string, filters: SearchFilters = {}): Promise<Annotation[]> {
    return this.withDomainError('search', () => this.deps.annotations.searchByText(query, filters));
  }

  setTags(
    id: AnnotationId,
    tagIds: readonly TagId[],
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation> {
    return this.update(id, { tags: tagIds }, options);
  }

  setFavorite(
    id: AnnotationId,
    value: boolean,
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation> {
    return this.update(id, { favorite: value }, options);
  }

  async bulkSetColor(
    ids: readonly AnnotationId[],
    color: AnnotationColor,
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation[]> {
    return this.withDomainError('bulkSetColor', async () => {
      if (!isAnnotationColor(color)) {
        throw new DomainError('domain/annotations.invalid-color', 'Annotation color is invalid');
      }
      const updated: Annotation[] = [];
      for (const id of ids) {
        updated.push(await this.update(id, { color }, options));
      }
      this.deps.events.emit({
        type: 'annotation.bulkUpdated',
        annotations: updated,
        origin: origin(options),
        change: { color },
      });
      return updated;
    });
  }

  async bulkSetTags(
    ids: readonly AnnotationId[],
    tagIds: readonly TagId[],
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation[]> {
    return this.withDomainError('bulkSetTags', async () => {
      await this.ensureTags(tagIds);
      const updated: Annotation[] = [];
      for (const id of ids) {
        updated.push(await this.update(id, { tags: tagIds }, options));
      }
      this.deps.events.emit({
        type: 'annotation.bulkUpdated',
        annotations: updated,
        origin: origin(options),
        change: { tags: tagIds },
      });
      return updated;
    });
  }

  async bulkSetFavorite(
    ids: readonly AnnotationId[],
    value: boolean,
    options: AnnotationMutationOptions = {},
  ): Promise<Annotation[]> {
    return this.withDomainError('bulkSetFavorite', async () => {
      const updated: Annotation[] = [];
      for (const id of ids) {
        updated.push(await this.setFavorite(id, value, options));
      }
      this.deps.events.emit({
        type: 'annotation.bulkUpdated',
        annotations: updated,
        origin: origin(options),
        change: { favorite: value },
      });
      return updated;
    });
  }

  async export(ids: readonly AnnotationId[], format: 'json' | 'markdown'): Promise<string> {
    return this.withDomainError('export', async () => {
      const annotations: Annotation[] = [];
      for (const id of ids) {
        annotations.push(await this.requireAnnotation(id));
      }
      if (format === 'json') {
        return JSON.stringify({ annotations }, null, 2);
      }
      return annotations
        .map((annotation) => {
          const tags = annotation.tags.length === 0 ? '' : `\nTags: ${annotation.tags.join(', ')}`;
          const note = annotation.note.trim().length === 0 ? '' : `\n\n${annotation.note}`;
          return `> ${annotation.selectedText}${note}${tags}\nCreated: ${annotation.createdAt}`;
        })
        .join('\n\n---\n\n');
    });
  }

  async bulkImport(
    annotations: readonly Annotation[],
    options: AnnotationMutationOptions = {},
  ): Promise<{ imported: number }> {
    return this.withDomainError('bulkImport', async () => {
      for (const annotation of annotations) {
        this.validatePatch(annotation);
      }
      await this.deps.annotations.bulkPut(annotations);
      this.deps.events.emit({
        type: 'annotation.bulkImported',
        annotations,
        origin: origin(options),
      });
      return { imported: annotations.length };
    });
  }

  get(id: AnnotationId): Promise<Annotation | null> {
    return this.withDomainError('get', () => this.deps.annotations.get(id));
  }

  private async requireAnnotation(id: AnnotationId): Promise<Annotation> {
    const annotation = await this.deps.annotations.get(id);
    if (annotation === null) {
      throw new DomainError('domain/annotations.not-found', `Annotation not found: ${id}`);
    }
    return annotation;
  }

  private validateCreateInput(input: CreateAnnotationFromUiInput): void {
    this.canonicalUrl(input.url);
    if (input.title.trim().length === 0) {
      throw new DomainError('domain/annotations.invalid-title', 'Document title is required');
    }
    if (input.selectedText.trim().length === 0) {
      throw new DomainError(
        'domain/annotations.invalid-selected-text',
        'Selected text is required',
      );
    }
    this.validatePatch(input);
  }

  private validatePatch(patch: AnnotationPatch): void {
    if (patch.anchors !== undefined && !isValidAnchorBundle(patch.anchors)) {
      throw new DomainError('domain/annotations.invalid-anchors', 'Annotation anchors are invalid');
    }
    if (patch.kind !== undefined && !isAnnotationKind(patch.kind)) {
      throw new DomainError('domain/annotations.invalid-kind', 'Annotation kind is invalid');
    }
    if (patch.color !== undefined && !isAnnotationColor(patch.color)) {
      throw new DomainError('domain/annotations.invalid-color', 'Annotation color is invalid');
    }
  }

  private async ensureTags(tagIds: readonly TagId[]): Promise<void> {
    for (const tagId of tagIds) {
      const tag = await this.deps.tags.get(tagId);
      if (tag === null) {
        throw new DomainError('domain/annotations.invalid-tags', `Tag not found: ${tagId}`);
      }
    }
  }

  private canonicalUrl(url: string): string {
    try {
      return canonicalizeUrl(url);
    } catch (cause) {
      throw new DomainError('domain/annotations.invalid-url', 'Annotation URL is invalid', {
        cause,
      });
    }
  }

  private now(): Iso8601 {
    return this.deps.now?.() ?? nowIso();
  }

  private newId(): AnnotationId {
    return this.deps.newId?.() ?? newAnnotationId();
  }

  private async withDomainError<Result>(
    operation: string,
    work: () => Promise<Result>,
  ): Promise<Result> {
    try {
      return await work();
    } catch (cause) {
      if (isAnnotaurError(cause)) {
        if (cause instanceof DomainError) {
          throw cause;
        }
        throw new DomainError(
          `domain/annotations.${operation}`,
          `Annotation service operation failed: ${operation}`,
          { cause },
        );
      }
      throw new DomainError(
        `domain/annotations.${operation}`,
        `Annotation service operation failed: ${operation}`,
        { cause },
      );
    }
  }
}

const isAnnotaurError = (error: unknown): error is AnnotaurError =>
  error instanceof Error && 'code' in error && typeof error.code === 'string';

const origin = (options: AnnotationMutationOptions): AnnotationMutationOrigin =>
  options.origin ?? 'user';
