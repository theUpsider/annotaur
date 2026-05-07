// @requirement FR-023 FR-024 FR-025 FR-049 NFR-003 A11Y-001

import {
  ANNOTATION_COLORS,
  type Annotation,
  type AnnotationColor,
  type AnnotationId,
  type BackgroundEvent,
  type BackgroundRequest,
  type BackgroundResponse,
} from '@shared/index.js';

export type SyncStatus = {
  readonly state: 'idle' | 'syncing' | 'error';
  readonly error?: string;
  readonly lastSyncedAt?: string;
};
export interface PopupStats {
  readonly total: number;
  readonly today: number;
  readonly thisWeek: number;
  readonly byColor: Record<AnnotationColor, number>;
}
export interface PopupState {
  readonly view: 'home' | 'global-search';
  readonly stats: PopupStats;
  readonly recent: readonly Annotation[];
  readonly syncStatus: SyncStatus;
  readonly hasSelection: boolean;
  readonly selectionSnippet?: string;
  readonly sidePanelOpen: boolean;
  readonly isLoading: boolean;
  readonly error: string | null;
}
export type PopupListener = (state: PopupState) => void;
export type BackgroundRequestInput = BackgroundRequest extends infer Request
  ? Request extends BackgroundRequest
    ? Omit<Request, 'requestId'>
    : never
  : never;
export interface PopupMessagingClient {
  send(request: BackgroundRequestInput): Promise<BackgroundResponse>;
  subscribe?(listener: (event: BackgroundEvent) => void): () => void;
}
export interface PopupBrowserApi {
  readonly runtime?: { readonly openOptionsPage?: () => Promise<void> | void };
  readonly storage?: {
    readonly local?: { readonly get?: (key: string) => Promise<Record<string, unknown>> };
  };
}

const emptyColorCounts = (): Record<AnnotationColor, number> => ({
  yellow: 0,
  red: 0,
  green: 0,
  blue: 0,
  orange: 0,
  purple: 0,
});
const initialState = (): PopupState => ({
  view: 'home',
  stats: { total: 0, today: 0, thisWeek: 0, byColor: emptyColorCounts() },
  recent: [],
  syncStatus: { state: 'idle' },
  hasSelection: false,
  sidePanelOpen: false,
  isLoading: false,
  error: null,
});

export class PopupStore {
  #state: PopupState = initialState();
  #listeners = new Set<PopupListener>();
  #unsubscribeEvents: (() => void) | undefined;
  #all: readonly Annotation[] = [];
  #lastSequence = 0;
  constructor(
    readonly client: PopupMessagingClient,
    private readonly browserApi: PopupBrowserApi = {},
  ) {
    this.#unsubscribeEvents = this.client.subscribe?.((event) => void this.#handleEvent(event));
  }
  get state(): PopupState {
    return this.#state;
  }
  readonly actions = {
    refresh: async (): Promise<void> => this.refresh(),
    toggleSidePanel: async (): Promise<void> => this.toggleSidePanel(),
    annotateSelection: async (): Promise<void> => this.annotateSelection(),
    probeSelection: async (): Promise<void> => this.probeSelection(),
    openOptions: async (): Promise<void> => this.openOptions(),
    openSidePanelWithSearch: async (): Promise<void> => this.openSidePanelWithSearch(),
    showGlobalSearch: (): void => this.#patch({ view: 'global-search' }),
    showHome: (): void => this.#patch({ view: 'home' }),
    activate: async (id: AnnotationId): Promise<void> => this.activate(id),
  };
  subscribe(listener: PopupListener): () => void {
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
      const [annotations, selection] = await Promise.all([
        this.client.send({ type: 'annotations.list', allDocuments: true }),
        this.client.send({ type: 'selection.probe' }),
      ]);
      if (annotations.type !== 'annotations.list' || selection.type !== 'selection.probe') {
        throw new Error('Unexpected popup refresh response');
      }
      this.#all = annotations.annotations.filter((item) => item.deletedAt === null);
      this.#patch({
        stats: computeStats(this.#all),
        recent: sortRecent(this.#all),
        hasSelection: selection.hasSelection,
        ...(selection.snippet === undefined ? {} : { selectionSnippet: selection.snippet }),
        isLoading: false,
      });
    } catch (error) {
      this.#patch({ isLoading: false, error: message(error) });
    }
  }
  async toggleSidePanel(): Promise<void> {
    const response = await this.client.send({ type: 'sidepanel.toggle' });
    if (response.type === 'sidepanel.toggle') this.#patch({ sidePanelOpen: response.open });
  }
  async openSidePanelWithSearch(): Promise<void> {
    await this.client.send({ type: 'sidepanel.openWithFocus' });
    this.#patch({ sidePanelOpen: true });
  }
  async annotateSelection(): Promise<void> {
    if (!this.#state.hasSelection) return;
    const response = await this.client.send({ type: 'selection.annotate' });
    if (response.type === 'selection.annotate' && !response.ok)
      this.#patch({ error: 'Could not annotate the current selection' });
  }
  async probeSelection(): Promise<void> {
    const response = await this.client.send({ type: 'selection.probe' });
    if (response.type === 'selection.probe')
      this.#patch({
        hasSelection: response.hasSelection,
        ...(response.snippet === undefined ? {} : { selectionSnippet: response.snippet }),
      });
  }
  async openOptions(): Promise<void> {
    await this.browserApi.runtime?.openOptionsPage?.();
  }
  async activate(id: AnnotationId): Promise<void> {
    await this.client.send({ type: 'annotation.activate', id });
  }
  async #handleEvent(event: BackgroundEvent): Promise<void> {
    if ('sequence' in event && event.sequence !== undefined) {
      if (this.#lastSequence !== 0 && event.sequence !== this.#lastSequence + 1) {
        this.#lastSequence = event.sequence;
        await this.refresh();
        return;
      }
      this.#lastSequence = event.sequence;
    }
    if (event.type === 'annotation.created' || event.type === 'annotation.updated')
      this.#merge([event.annotation]);
    else if (event.type === 'annotation.deleted') this.#remove(event.id);
    else if (event.type === 'annotation.bulkImported') this.#merge(event.annotations);
    else if (event.type === 'sync.statusChanged' || event.type === 'sync.status') {
      this.#patch({
        syncStatus: {
          state: event.state,
          ...(event.error === undefined ? {} : { error: event.error }),
          ...(event.lastSyncedAt === undefined ? {} : { lastSyncedAt: event.lastSyncedAt }),
        },
      });
    } else if (event.type === 'documents.changed') await this.refresh();
  }
  #merge(items: readonly Annotation[]): void {
    const byId = new Map(this.#all.map((item) => [item.id, item]));
    for (const item of items) if (item.deletedAt === null) byId.set(item.id, item);
    this.#all = [...byId.values()];
    this.#patch({ stats: computeStats(this.#all), recent: sortRecent(this.#all) });
  }
  #remove(id: AnnotationId): void {
    this.#all = this.#all.filter((item) => item.id !== id);
    this.#patch({ stats: computeStats(this.#all), recent: sortRecent(this.#all) });
  }
  #patch(patch: Partial<PopupState>): void {
    this.#state = { ...this.#state, ...patch };
    this.#listeners.forEach((listener) => listener(this.#state));
  }
}

export const computeStats = (
  annotations: readonly Annotation[],
  now: Date = new Date(),
): PopupStats => {
  const byColor = emptyColorCounts();
  const todayKey = now.toISOString().slice(0, 10);
  const weekStart = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  let today = 0;
  let thisWeek = 0;
  for (const annotation of annotations) {
    byColor[annotation.color] += 1;
    if (annotation.createdAt.slice(0, 10) === todayKey) today += 1;
    if (Date.parse(annotation.createdAt) >= weekStart) thisWeek += 1;
  }
  for (const color of ANNOTATION_COLORS) byColor[color] ??= 0;
  return { total: annotations.length, today, thisWeek, byColor };
};
const sortRecent = (annotations: readonly Annotation[]): readonly Annotation[] =>
  [...annotations].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).slice(0, 5);
const message = (error: unknown): string =>
  error instanceof Error ? error.message : 'Popup operation failed';
