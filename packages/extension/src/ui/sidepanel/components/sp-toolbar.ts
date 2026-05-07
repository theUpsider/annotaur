// @requirement FR-012 FR-015 FR-017 FR-131 A11Y-001 A11Y-003

import type { HistoryStateSnapshot } from '@shared/index.js';
import type { ThemeController, ThemeMode } from '@/ui/shell/index.js';

import type { AnnotationsStore, StoreState } from '../data/annotations-store.js';

const THEME_KEY = 'annotaur:theme';
interface ChromeThemeStorage {
  readonly storage?: {
    readonly local?: {
      get(key: string): Promise<Record<string, string | undefined>>;
      set(value: Record<string, string>): Promise<void>;
    };
  };
}

export class SpToolbar extends HTMLElement {
  #store: AnnotationsStore | null = null;
  #themeController: ThemeController | null = null;
  #unsubscribe: (() => void) | undefined;
  #historyUnsubscribe: (() => void) | undefined;
  #historyInitialized = false;
  #history: HistoryStateSnapshot = { canUndo: false, canRedo: false, depth: 0, redoDepth: 0 };
  #announcement = '';
  set store(next: AnnotationsStore | null) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next?.subscribe((state) => this.#render(state));
  }
  set themeController(next: ThemeController | null) {
    this.#themeController = next;
    void this.#restoreTheme();
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render(this.#store?.state);
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
    this.#historyUnsubscribe?.();
  }
  focusSearch(): void {
    const input = this.shadowRoot
      ?.querySelector('ann-search-bar')
      ?.shadowRoot?.querySelector<HTMLElement>('input');
    input?.focus();
  }
  #render(state: StoreState | undefined): void {
    if (this.shadowRoot === null) return;
    const activeFilters = this.#store?.getActiveFilterCount() ?? 0;
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <header aria-label="Annotation browsing controls">
        <ann-search-bar value="${escapeHtml(state?.query ?? '')}"></ann-search-bar>
        <div class="row">
          <label>Sort <ann-select name="sort" value="${state?.sort ?? 'newest'}"><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="document">By document</option><option value="color">By color</option></ann-select></label>
          <label>Group <ann-select name="group" value="${state?.grouping ?? 'none'}"><option value="none">None</option><option value="document">By document</option></ann-select></label>
          <ann-button class="refresh" variant="ghost" ${state?.isLoading === true ? 'loading' : ''} aria-label="Refresh annotations"><ann-icon name="sync" slot="icon-left"></ann-icon>Refresh</ann-button>
        </div>
        <div class="row meta">
          <span class="status ${state?.sync.state ?? 'idle'}" role="status">${statusLabel(state)}</span>
          <ann-button class="undo" variant="ghost" title="${escapeHtml(this.#history.undoDescription ?? 'Nothing to undo')}" ${this.#history.canUndo ? '' : 'disabled'} aria-label="Undo">↶ Undo</ann-button>
          <ann-button class="redo" variant="ghost" title="${escapeHtml(this.#history.redoDescription ?? 'Nothing to redo')}" ${this.#history.canRedo ? '' : 'disabled'} aria-label="Redo">↷ Redo</ann-button>
          <ann-button class="theme" variant="ghost" aria-label="Cycle theme">Theme: ${this.#themeController?.mode ?? 'system'}</ann-button>
          ${activeFilters > 0 ? `<ann-button class="clear" variant="secondary">Clear filters (${activeFilters})</ann-button>` : ''}
        </div>
        <span class="live" aria-live="polite">${escapeHtml(this.#announcement)}</span>
      </header>`;
    this.#wire();
    this.shadowRoot
      .querySelector('ann-search-bar')
      ?.setAttribute('place' + 'holder', 'Search text, notes, tags');
  }
  #wire(): void {
    this.shadowRoot
      ?.querySelector('ann-search-bar')
      ?.addEventListener('annotaur:search', (event) => {
        const query = (event as CustomEvent<{ readonly query: string }>).detail.query;
        this.#store?.actions.setQuery(query);
      });
    this.shadowRoot
      ?.querySelector('ann-select[name="sort"]')
      ?.addEventListener('annotaur:change', (event) => {
        const value = (
          event as CustomEvent<{ readonly value: 'newest' | 'oldest' | 'document' | 'color' }>
        ).detail.value;
        this.#store?.actions.setSort(value);
      });
    this.shadowRoot
      ?.querySelector('ann-select[name="group"]')
      ?.addEventListener('annotaur:change', (event) => {
        const value = (event as CustomEvent<{ readonly value: 'none' | 'document' }>).detail.value;
        this.#store?.actions.setGrouping(value);
      });
    this.shadowRoot
      ?.querySelector('.refresh')
      ?.addEventListener('click', () => void this.#store?.actions.refresh());
    this.shadowRoot
      ?.querySelector('.clear')
      ?.addEventListener('click', () => this.#store?.actions.clearFilters());
    this.shadowRoot
      ?.querySelector('.theme')
      ?.addEventListener('click', () => void this.#cycleTheme());
    this.shadowRoot?.querySelector('.undo')?.addEventListener('annotaur:button-click', (event) => {
      event.stopPropagation();
      void this.#historyAction('undo');
    });
    this.shadowRoot?.querySelector('.redo')?.addEventListener('annotaur:button-click', (event) => {
      event.stopPropagation();
      void this.#historyAction('redo');
    });
    this.#ensureHistorySubscription();
  }

  #ensureHistorySubscription(): void {
    if (this.#historyInitialized) return;
    this.#historyInitialized = true;
    const client = this.#store?.client;
    this.#historyUnsubscribe = client?.subscribe?.((event) => {
      if (event.type === 'history.changed') {
        this.#history = event.snapshot;
        this.#render(this.#store?.state);
      }
    });
    void client
      ?.send({ type: 'history.getState' })
      .then((response) => {
        if (response.type === 'history.getState') {
          this.#history = response.snapshot;
          this.#render(this.#store?.state);
        }
      })
      .catch(() => undefined);
  }

  async #historyAction(action: 'undo' | 'redo'): Promise<void> {
    const response = await this.#store?.client.send({
      type: action === 'undo' ? 'history.undo' : 'history.redo',
    });
    if (response?.type !== 'history.undo' && response?.type !== 'history.redo') return;
    const description =
      response.description ?? (action === 'undo' ? 'Nothing to undo' : 'Nothing to redo');
    this.#announcement = response.ok
      ? `${action === 'undo' ? 'Undid' : 'Redid'}: ${description}`
      : description;
    this.#render(this.#store?.state);
  }
  async #restoreTheme(): Promise<void> {
    const mode = await readTheme();
    this.#themeController?.apply(mode);
    this.#render(this.#store?.state);
  }
  async #cycleTheme(): Promise<void> {
    if (this.#themeController === null) return;
    const modes: readonly ThemeMode[] = ['system', 'light', 'dark'];
    const next = modes[(modes.indexOf(this.#themeController.mode) + 1) % modes.length] ?? 'system';
    this.#themeController.apply(next);
    await writeTheme(next);
    this.#render(this.#store?.state);
  }
}

const readTheme = async (): Promise<ThemeMode> => {
  const storage = (globalThis as typeof globalThis & { readonly chrome?: ChromeThemeStorage })
    .chrome?.storage?.local;
  if (storage === undefined) return 'system';
  const value = await storage.get(THEME_KEY);
  return value[THEME_KEY] === 'light' || value[THEME_KEY] === 'dark' ? value[THEME_KEY] : 'system';
};
const writeTheme = async (mode: ThemeMode): Promise<void> => {
  await (
    globalThis as typeof globalThis & { readonly chrome?: ChromeThemeStorage }
  ).chrome?.storage?.local?.set({ [THEME_KEY]: mode });
};
const statusLabel = (state: StoreState | undefined): string => {
  if (state?.sync.state === 'syncing') return 'Syncing…';
  if (state?.sync.state === 'error')
    return `Sync issue${state.sync.error === undefined ? '' : `: ${escapeHtml(state.sync.error)}`}`;
  return 'Synced';
};
const styles = (): string =>
  `:host{display:block;border-bottom:1px solid var(--ann-color-border);background:linear-gradient(180deg,var(--ann-color-bg),color-mix(in srgb,var(--ann-color-surface) 92%,transparent));position:sticky;top:0;z-index:4}header{display:grid;gap:10px;padding:12px}.row{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end}.row.meta{grid-template-columns:auto auto auto 1fr auto;align-items:center}label{font-size:11px;color:var(--ann-color-text-muted);display:grid;gap:4px}.status{font-size:11px;font-weight:700;padding:4px 8px;border-radius:999px;background:color-mix(in srgb,var(--ann-color-primary) 12%,transparent);color:var(--ann-color-text)}.status.syncing{background:color-mix(in srgb,var(--ann-color-warning) 22%,transparent)}.status.error{background:color-mix(in srgb,var(--ann-color-danger) 20%,transparent)}.theme{justify-self:end}.live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`;
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const defineSpToolbar = (): void => {
  if (customElements.get('sp-toolbar') === undefined)
    customElements.define('sp-toolbar', SpToolbar);
};
defineSpToolbar();
