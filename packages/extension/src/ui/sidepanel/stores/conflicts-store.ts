// @requirement FR-101 FR-102 FR-103 FR-104 FR-105 FR-106 FR-107 FR-108 A11Y-021

import type {
  BackgroundEvent,
  ConflictResolution,
  ConflictView,
  ResolutionOutcome,
} from '@shared/index.js';

import type { BackgroundRequestInput, MessagingClientLike } from '../data/annotations-store.js';

export interface ConflictsState {
  readonly conflicts: readonly ConflictView[];
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly count: number;
  readonly selected: ReadonlySet<string>;
  readonly announcement: string;
}

export type ConflictsListener = (state: ConflictsState) => void;

export class ConflictsStore {
  #state: ConflictsState = {
    conflicts: [],
    isLoading: false,
    error: null,
    count: 0,
    selected: new Set<string>(),
    announcement: '',
  };
  readonly #listeners = new Set<ConflictsListener>();
  readonly #unsubscribe: (() => void) | undefined;

  constructor(readonly client: MessagingClientLike) {
    this.#unsubscribe = client.subscribe?.((event) => void this.#handleEvent(event));
  }

  get state(): ConflictsState {
    return this.#state;
  }

  readonly actions = {
    refresh: async (): Promise<void> => this.refresh(),
    toggle: (id: string): void => this.toggle(id),
    selectAll: (): void => this.selectAll(),
    clearSelection: (): void => this.patch({ selected: new Set<string>() }),
    resolve: async (
      id: string,
      resolution: ConflictResolution,
      mergedPayload?: unknown,
    ): Promise<ResolutionOutcome> => this.resolve(id, resolution, mergedPayload),
    resolveSelected: async (resolution: Exclude<ConflictResolution, 'merge'>): Promise<void> =>
      this.resolveSelected(resolution),
  };

  subscribe(listener: ConflictsListener): () => void {
    this.#listeners.add(listener);
    listener(this.#state);
    return () => this.#listeners.delete(listener);
  }

  dispose(): void {
    this.#unsubscribe?.();
    this.#listeners.clear();
  }

  async refresh(): Promise<void> {
    this.patch({ isLoading: true, error: null });
    try {
      const response = await this.client.send({ type: 'conflicts.list' });
      if (response.type !== 'conflicts.list') throw new Error('Unexpected conflicts response');
      const ids = new Set(response.conflicts.map((conflict) => conflict.resourceId));
      this.patch({
        conflicts: response.conflicts,
        count: response.conflicts.length,
        selected: intersect(this.#state.selected, ids),
        isLoading: false,
        error: null,
      });
    } catch (error) {
      this.patch({ isLoading: false, error: message(error) });
    }
  }

  toggle(id: string): void {
    const selected = new Set(this.#state.selected);
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    this.patch({ selected });
  }

  selectAll(): void {
    const allIds = this.#state.conflicts.map((conflict) => conflict.resourceId);
    const selected = this.#state.selected.size === allIds.length ? [] : allIds;
    this.patch({ selected: new Set(selected) });
  }

  async resolve(
    id: string,
    resolution: ConflictResolution,
    mergedPayload?: unknown,
  ): Promise<ResolutionOutcome> {
    const response = await this.client.send(requestForResolution(id, resolution, mergedPayload));
    if (response.type !== 'conflicts.resolve') throw new Error('Unexpected resolution response');
    if (response.outcome.ok) {
      this.patch({ announcement: `Resolved: ${label(resolution)}` });
      await this.refresh();
    } else {
      this.patch({ error: response.outcome.details ?? response.outcome.reason });
    }
    return response.outcome;
  }

  async resolveSelected(resolution: Exclude<ConflictResolution, 'merge'>): Promise<void> {
    const ids = [...this.#state.selected];
    if (ids.length === 0) return;
    const response = await this.client.send({ type: 'conflicts.resolveBatch', ids, resolution });
    if (response.type !== 'conflicts.resolveBatch') throw new Error('Unexpected batch response');
    const failed = response.result.failed.length;
    this.patch({
      announcement:
        failed === 0
          ? `Resolved: ${label(resolution)}`
          : `Resolved ${response.result.resolved.length}; ${failed} failed`,
      selected: new Set<string>(),
    });
    await this.refresh();
  }

  async #handleEvent(event: BackgroundEvent): Promise<void> {
    if (event.type !== 'conflicts.changed') return;
    this.patch({ count: event.count, announcement: `${event.count} conflicts ready for review` });
    await this.refresh();
  }

  private patch(patch: Partial<ConflictsState>): void {
    this.#state = { ...this.#state, ...patch };
    this.#listeners.forEach((listener) => listener(this.#state));
  }
}

const requestForResolution = (
  id: string,
  resolution: ConflictResolution,
  mergedPayload: unknown,
): Extract<BackgroundRequestInput, { readonly type: 'conflicts.resolve' }> => ({
  type: 'conflicts.resolve',
  id,
  resolution,
  ...(mergedPayload === undefined ? {} : { mergedPayload }),
});

const intersect = (
  selected: ReadonlySet<string>,
  available: ReadonlySet<string>,
): ReadonlySet<string> => new Set([...selected].filter((id) => available.has(id)));

const message = (error: unknown): string =>
  error instanceof Error ? error.message : 'Conflict operation failed';

const label = (resolution: ConflictResolution): string => resolution.replace('-', ' ');
