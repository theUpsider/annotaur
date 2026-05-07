// @requirement FR-002 FR-007 FR-008 FR-009 FR-010 FR-012 FR-013 FR-014 FR-015 FR-016 NFR-002

import {
  ANNOTATION_COLORS,
  type Annotation,
  type AnnotationColor,
  type AnnotationId,
  type BackgroundEvent,
  type BackgroundRequest,
  type BackgroundResponse,
  type DocumentId,
  type DocumentRef,
  type Iso8601,
  type TagId,
} from '@shared/index.js';

export type SortMode = 'newest' | 'oldest' | 'document' | 'color';
export type GroupingMode = 'none' | 'document';
export type SyncState = 'idle' | 'syncing' | 'error';
export interface AnnotationFilters {
  readonly tags: ReadonlySet<TagId>;
  readonly colors: ReadonlySet<AnnotationColor>;
  readonly documentId?: DocumentId;
  readonly createdFrom?: string;
  readonly createdTo?: string;
  readonly favoritesOnly: boolean;
}
export interface StoreState {
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly query: string;
  readonly filters: AnnotationFilters;
  readonly sort: SortMode;
  readonly grouping: GroupingMode;
  readonly selection: ReadonlySet<AnnotationId>;
  readonly sync: {
    readonly state: SyncState;
    readonly error?: string;
    readonly lastSyncedAt?: Iso8601;
  };
}
export interface GroupedAnnotations {
  readonly document: DocumentRef | null;
  readonly annotations: readonly Annotation[];
}
export type StoreListener = (state: StoreState) => void;
export type BackgroundRequestInput = BackgroundRequest extends infer Request
  ? Request extends BackgroundRequest
    ? Omit<Request, 'requestId'>
    : never
  : never;
export interface MessagingClientLike {
  send(request: BackgroundRequestInput): Promise<BackgroundResponse>;
  subscribe?(listener: (event: BackgroundEvent) => void): () => void;
}

const emptyFilters = (): AnnotationFilters => ({
  tags: new Set<TagId>(),
  colors: new Set<AnnotationColor>(),
  favoritesOnly: false,
});

export class AnnotationsStore {
  #state: StoreState = {
    annotations: [],
    documents: [],
    isLoading: false,
    error: null,
    query: '',
    filters: emptyFilters(),
    sort: 'newest',
    grouping: 'none',
    selection: new Set<AnnotationId>(),
    sync: { state: 'idle' },
  };
  #listeners = new Set<StoreListener>();
  #anchorId: AnnotationId | null = null;
  #lastSequence = 0;
  #unsubscribeEvents: (() => void) | undefined;
  #filteredCache: { readonly key: string; readonly value: readonly Annotation[] } | undefined;
  #groupedCache:
    | { readonly key: string; readonly value: readonly GroupedAnnotations[] }
    | undefined;
  constructor(readonly client: MessagingClientLike) {
    this.#unsubscribeEvents = client.subscribe?.((event) => void this.#handleEvent(event));
  }
  get state(): StoreState {
    return this.#state;
  }
  readonly actions = {
    refresh: async (): Promise<void> => this.refresh(),
    setQuery: (q: string): void => this.#patch({ query: q }),
    toggleTagFilter: (id: TagId): void =>
      this.#setFilters(toggleSet(this.#state.filters.tags, id, 'tags')),
    toggleColorFilter: (c: AnnotationColor): void =>
      this.#setFilters(toggleSet(this.#state.filters.colors, c, 'colors')),
    setFavoritesOnly: (value: boolean): void => this.#setFilters({ favoritesOnly: value }),
    setDocumentFilter: (id: DocumentId | null): void => this.#setDocumentFilter(id),
    setDateRange: (createdFrom?: string, createdTo?: string): void =>
      this.#setDateRange(createdFrom, createdTo),
    setSort: (sort: SortMode): void => this.#patch({ sort }),
    setGrouping: (grouping: GroupingMode): void => this.#patch({ grouping }),
    clearFilters: (): void => this.#patch({ query: '', filters: emptyFilters() }),
    select: (id: AnnotationId): void => this.#selectOne(id),
    selectRange: (toId: AnnotationId): void => this.#selectRange(toId),
    selectAll: (visibleIds: readonly AnnotationId[]): void =>
      this.#patch({ selection: new Set(visibleIds) }),
    clearSelection: (): void => this.#patch({ selection: new Set<AnnotationId>(), error: null }),
    deleteSelected: async (): Promise<void> => this.#deleteSelected(),
    setColorForSelected: async (color: AnnotationColor): Promise<void> =>
      this.#setColorForSelected(color),
    setTagsForSelected: async (tags: readonly TagId[]): Promise<void> =>
      this.#setTagsForSelected(tags),
    setFavorite: async (id: AnnotationId, value: boolean): Promise<void> =>
      this.#setFavorite(id, value),
    setFavoriteForSelected: async (value: boolean): Promise<void> =>
      this.#setFavoriteForSelected(value),
    exportSelected: async (format: 'json' | 'markdown'): Promise<Blob> =>
      this.#exportSelected(format),
    activate: async (id: AnnotationId): Promise<void> => this.#activate(id),
  };
  subscribe(listener: StoreListener): () => void {
    this.#listeners.add(listener);
    listener(this.#state);
    return () => this.#listeners.delete(listener);
  }
  dispose(): void {
    this.#unsubscribeEvents?.();
    this.#listeners.clear();
  }
  async refresh(): Promise<void> {
    this.#patch({ isLoading: true, error: null });
    try {
      const [annotationsResponse, documentsResponse] = await Promise.all([
        this.client.send({ type: 'annotations.list', allDocuments: true }),
        this.client.send({ type: 'documents.list' }),
      ]);
      if (
        annotationsResponse.type !== 'annotations.list' ||
        documentsResponse.type !== 'documents.list'
      ) {
        throw new Error('Unexpected side panel refresh response');
      }
      this.#patch({
        annotations: annotationsResponse.annotations.filter(
          (annotation) => annotation.deletedAt === null,
        ),
        documents: documentsResponse.documents,
        isLoading: false,
        error: null,
      });
    } catch (error) {
      this.#patch({ isLoading: false, error: errorMessage(error) });
    }
  }
  getFilteredSorted(): readonly Annotation[] {
    const key = JSON.stringify({
      ids: this.#state.annotations.map((a) => `${a.id}:${a.updatedAt}`).join('|'),
      docs: this.#state.documents.map((d) => `${d.id}:${d.title}`).join('|'),
      q: this.#state.query,
      tags: [...this.#state.filters.tags].sort(),
      colors: [...this.#state.filters.colors].sort(),
      documentId: this.#state.filters.documentId,
      createdFrom: this.#state.filters.createdFrom,
      createdTo: this.#state.filters.createdTo,
      favoritesOnly: this.#state.filters.favoritesOnly,
      sort: this.#state.sort,
    });
    if (this.#filteredCache?.key === key) return this.#filteredCache.value;
    const documentTitle = this.#documentTitleMap();
    const normalizedQuery = normalize(this.#state.query);
    const value = this.#state.annotations
      .filter((annotation) => matchesFilters(annotation, normalizedQuery, this.#state.filters))
      .sort((left, right) => compareAnnotations(left, right, this.#state.sort, documentTitle));
    this.#filteredCache = { key, value };
    return value;
  }
  getGrouped(): readonly GroupedAnnotations[] {
    const filtered = this.getFilteredSorted();
    const key = `${this.#state.grouping}:${filtered.map((a) => a.id).join('|')}:${this.#state.documents.map((d) => d.id).join('|')}`;
    if (this.#groupedCache?.key === key) return this.#groupedCache.value;
    if (this.#state.grouping === 'none') {
      const value = [{ document: null, annotations: filtered }];
      this.#groupedCache = { key, value };
      return value;
    }
    const docs = new Map(this.#state.documents.map((doc) => [doc.id, doc]));
    const groups = new Map<DocumentId, Annotation[]>();
    for (const annotation of filtered) {
      groups.set(annotation.documentId, [...(groups.get(annotation.documentId) ?? []), annotation]);
    }
    const value = [...groups.entries()].map(([documentId, annotations]) => ({
      document: docs.get(documentId) ?? null,
      annotations,
    }));
    this.#groupedCache = { key, value };
    return value;
  }
  getVisibleIds(): readonly AnnotationId[] {
    return this.getFilteredSorted().map((annotation) => annotation.id);
  }
  getActiveFilterCount(): number {
    const filters = this.#state.filters;
    return (
      filters.tags.size +
      filters.colors.size +
      (filters.documentId === undefined ? 0 : 1) +
      (filters.createdFrom === undefined ? 0 : 1) +
      (filters.createdTo === undefined ? 0 : 1) +
      (filters.favoritesOnly ? 1 : 0) +
      (this.#state.query.trim().length === 0 ? 0 : 1)
    );
  }
  getStats(): { readonly total: number; readonly visible: number; readonly selected: number } {
    return {
      total: this.#state.annotations.length,
      visible: this.getVisibleIds().length,
      selected: this.#state.selection.size,
    };
  }
  getAllTags(): readonly TagId[] {
    return [...new Set(this.#state.annotations.flatMap((annotation) => annotation.tags))].sort();
  }
  getTagCounts(): ReadonlyMap<TagId, number> {
    const counts = new Map<TagId, number>();
    for (const annotation of this.#state.annotations) {
      for (const tag of annotation.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return counts;
  }
  getColorCounts(): ReadonlyMap<AnnotationColor, number> {
    const counts = new Map<AnnotationColor, number>();
    for (const color of ANNOTATION_COLORS) counts.set(color, 0);
    for (const annotation of this.#state.annotations)
      counts.set(annotation.color, (counts.get(annotation.color) ?? 0) + 1);
    return counts;
  }
  #setFilters(patch: Partial<AnnotationFilters>): void {
    this.#patch({ filters: { ...this.#state.filters, ...patch } });
  }
  #setDocumentFilter(id: DocumentId | null): void {
    const { documentId: _documentId, ...rest } = this.#state.filters;
    this.#patch({ filters: id === null ? rest : { ...rest, documentId: id } });
  }
  #setDateRange(createdFrom?: string, createdTo?: string): void {
    const { createdFrom: _from, createdTo: _to, ...rest } = this.#state.filters;
    this.#patch({
      filters: {
        ...rest,
        ...(createdFrom === undefined ? {} : { createdFrom }),
        ...(createdTo === undefined ? {} : { createdTo }),
      },
    });
  }
  #selectOne(id: AnnotationId): void {
    const selection = new Set(this.#state.selection);
    if (selection.has(id)) selection.delete(id);
    else selection.add(id);
    this.#anchorId = id;
    this.#patch({ selection });
  }
  #selectRange(toId: AnnotationId): void {
    const visible = this.getVisibleIds();
    const fromIndex = this.#anchorId === null ? -1 : visible.indexOf(this.#anchorId);
    const toIndex = visible.indexOf(toId);
    if (fromIndex < 0 || toIndex < 0) {
      this.#selectOne(toId);
      return;
    }
    const [start, end] = [Math.min(fromIndex, toIndex), Math.max(fromIndex, toIndex)];
    this.#patch({
      selection: new Set([...this.#state.selection, ...visible.slice(start, end + 1)]),
    });
  }
  async #deleteSelected(): Promise<void> {
    const ids = [...this.#state.selection];
    if (ids.length === 0) return;
    const previous = this.#state.annotations;
    this.#patch({
      annotations: previous.filter((annotation) => !ids.includes(annotation.id)),
      selection: new Set<AnnotationId>(),
    });
    try {
      await this.client.send({ type: 'annotations.bulkDelete', ids });
    } catch (error) {
      this.#patch({ annotations: previous, error: errorMessage(error) });
    }
  }
  async #setColorForSelected(color: AnnotationColor): Promise<void> {
    const ids = [...this.#state.selection];
    await this.#optimisticUpdate(ids, { color }, async () => {
      const response = await this.client.send({ type: 'annotations.bulkSetColor', ids, color });
      if (response.type !== 'annotations.bulkSetColor')
        throw new Error('Unexpected color response');
      return response;
    });
  }
  async #setTagsForSelected(tags: readonly TagId[]): Promise<void> {
    const ids = [...this.#state.selection];
    await this.#optimisticUpdate(ids, { tags }, async () => {
      const response = await this.client.send({
        type: 'annotations.bulkSetTags',
        ids,
        tagIds: tags,
      });
      if (response.type !== 'annotations.bulkSetTags') throw new Error('Unexpected tag response');
      return response;
    });
  }
  async #setFavorite(id: AnnotationId, value: boolean): Promise<void> {
    await this.#optimisticUpdate([id], { favorite: value }, async () => {
      const response = await this.client.send({ type: 'annotations.setFavorite', id, value });
      if (response.type !== 'annotations.setFavorite')
        throw new Error('Unexpected favorite response');
      return { annotations: [response.annotation] };
    });
  }
  async #setFavoriteForSelected(value: boolean): Promise<void> {
    const ids = [...this.#state.selection];
    await this.#optimisticUpdate(ids, { favorite: value }, async () => {
      const response = await this.client.send({ type: 'annotations.bulkSetFavorite', ids, value });
      if (response.type !== 'annotations.bulkSetFavorite')
        throw new Error('Unexpected bulk favorite response');
      return response;
    });
  }
  async #optimisticUpdate(
    ids: readonly AnnotationId[],
    patch: Partial<Pick<Annotation, 'color' | 'tags' | 'favorite'>>,
    send: () => Promise<{ readonly annotations: readonly Annotation[] }>,
  ): Promise<void> {
    if (ids.length === 0) return;
    const previous = this.#state.annotations;
    this.#patch({
      annotations: previous.map((annotation) =>
        ids.includes(annotation.id) ? { ...annotation, ...patch } : annotation,
      ),
    });
    try {
      const response = await send();
      this.#mergeAnnotations(response.annotations);
    } catch (error) {
      this.#patch({ annotations: previous, error: errorMessage(error) });
    }
  }
  async #exportSelected(format: 'json' | 'markdown'): Promise<Blob> {
    const ids = [...this.#state.selection];
    const response = await this.client.send({ type: 'annotations.export', ids, format });
    if (response.type !== 'annotations.export') throw new Error('Unexpected export response');
    return new Blob([new Blob([response.content], { type: response.mimeType })], {
      type: response.mimeType,
    });
  }
  async #activate(id: AnnotationId): Promise<void> {
    await this.client.send({ type: 'annotation.activate', id });
  }
  async #handleEvent(event: BackgroundEvent): Promise<void> {
    if ('sequence' in event && event.sequence !== undefined) {
      if (event.sequence !== this.#lastSequence + 1) {
        this.#lastSequence = event.sequence;
        await this.refresh();
        return;
      }
      this.#lastSequence = event.sequence;
    }
    if (event.type === 'annotation.created' || event.type === 'annotation.updated')
      this.#mergeAnnotations([event.annotation]);
    else if (event.type === 'annotation.deleted')
      this.#patch({ annotations: this.#state.annotations.filter((a) => a.id !== event.id) });
    else if (event.type === 'annotation.bulkImported') this.#mergeAnnotations(event.annotations);
    else if (event.type === 'documents.changed') this.#patch({ documents: event.documents });
    else if (event.type === 'sync.status' || event.type === 'sync.statusChanged')
      this.#patch({
        sync: {
          state: event.state,
          ...(event.error === undefined ? {} : { error: event.error }),
          ...(event.lastSyncedAt === undefined ? {} : { lastSyncedAt: event.lastSyncedAt }),
        },
      });
  }
  #mergeAnnotations(annotations: readonly Annotation[]): void {
    const byId = new Map(this.#state.annotations.map((annotation) => [annotation.id, annotation]));
    for (const annotation of annotations)
      if (annotation.deletedAt === null) byId.set(annotation.id, annotation);
    this.#patch({ annotations: [...byId.values()] });
  }
  #documentTitleMap(): ReadonlyMap<DocumentId, string> {
    return new Map(this.#state.documents.map((doc) => [doc.id, doc.title]));
  }
  #patch(patch: Partial<StoreState>): void {
    this.#state = { ...this.#state, ...patch };
    this.#filteredCache = undefined;
    this.#groupedCache = undefined;
    this.#listeners.forEach((listener) => listener(this.#state));
  }
}

const toggleSet = <Value>(
  source: ReadonlySet<Value>,
  value: Value,
  key: 'tags' | 'colors',
): Partial<AnnotationFilters> => {
  const next = new Set(source);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return key === 'tags' ? { tags: next as Set<TagId> } : { colors: next as Set<AnnotationColor> };
};
const normalize = (value: string): string => value.trim().toLocaleLowerCase();
const matchesFilters = (
  annotation: Annotation,
  query: string,
  filters: AnnotationFilters,
): boolean => {
  if (filters.documentId !== undefined && annotation.documentId !== filters.documentId)
    return false;
  if (filters.colors.size > 0 && !filters.colors.has(annotation.color)) return false;
  if (filters.favoritesOnly && !annotation.favorite) return false;
  if (filters.tags.size > 0 && !annotation.tags.some((tag) => filters.tags.has(tag))) return false;
  if (filters.createdFrom !== undefined && annotation.createdAt.slice(0, 10) < filters.createdFrom)
    return false;
  if (filters.createdTo !== undefined && annotation.createdAt.slice(0, 10) > filters.createdTo)
    return false;
  if (query.length === 0) return true;
  return normalize(
    `${annotation.selectedText} ${annotation.note} ${annotation.tags.join(' ')}`,
  ).includes(query);
};
const compareAnnotations = (
  left: Annotation,
  right: Annotation,
  sort: SortMode,
  documentTitle: ReadonlyMap<DocumentId, string>,
): number => {
  if (sort === 'oldest')
    return left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id);
  if (sort === 'document')
    return (
      (documentTitle.get(left.documentId) ?? '').localeCompare(
        documentTitle.get(right.documentId) ?? '',
      ) || right.createdAt.localeCompare(left.createdAt)
    );
  if (sort === 'color')
    return left.color.localeCompare(right.color) || right.createdAt.localeCompare(left.createdAt);
  return right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id);
};
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Side panel operation failed';
