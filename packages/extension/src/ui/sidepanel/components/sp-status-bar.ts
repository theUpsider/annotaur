// @requirement FR-015 A11Y-001 A11Y-004

import type { AnnotationsStore, StoreState } from '../data/annotations-store.js';
import type { ConflictsStore } from '../stores/conflicts-store.js';
import './sp-conflict-badge.js';
import { formatRelative } from './format.js';

export class SpStatusBar extends HTMLElement {
  #store: AnnotationsStore | null = null;
  #conflictsStore: ConflictsStore | null = null;
  #unsubscribe: (() => void) | undefined;
  set store(next: AnnotationsStore | null) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next?.subscribe((state) => this.#render(state));
  }
  set conflictsStore(next: ConflictsStore | null) {
    this.#conflictsStore = next;
    this.#render(this.#store?.state);
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render(this.#store?.state);
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }
  #render(state: StoreState | undefined): void {
    if (this.shadowRoot === null) return;
    const stats = this.#store?.getStats() ?? { total: 0, visible: 0, selected: 0 };
    const filterCount = this.#store?.getActiveFilterCount() ?? 0;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><footer role="status" aria-live="polite"><span>${stats.visible}/${stats.total} visible</span><span>${filterCount === 0 ? 'No filters' : `${filterCount} filters`}</span><span>${stats.selected} selected</span><span class="sync ${state?.sync.state ?? 'idle'}">${syncText(state)}</span><sp-conflict-badge></sp-conflict-badge></footer>`;
    const badge = this.shadowRoot.querySelector<HTMLElement & { store?: ConflictsStore | null }>(
      'sp-conflict-badge',
    );
    if (badge !== null) badge.store = this.#conflictsStore;
  }
}
const syncText = (state: StoreState | undefined): string => {
  if (state?.sync.state === 'syncing') return '● Syncing';
  if (state?.sync.state === 'error') return `▲ ${state.sync.error ?? 'Sync error'}`;
  if (state?.sync.lastSyncedAt !== undefined)
    return `✓ Synced ${formatRelative(state.sync.lastSyncedAt)}`;
  return '✓ Ready';
};
const styles = (): string =>
  `:host{display:block}footer{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:7px 12px;border-top:1px solid var(--ann-color-border);background:var(--ann-color-surface);font-size:11px;color:var(--ann-color-text-muted)}sp-conflict-badge{margin-left:auto}.sync{font-weight:750;color:var(--ann-color-text)}.sync.syncing{color:var(--ann-color-warning)}.sync.error{color:var(--ann-color-danger)}`;
export const defineSpStatusBar = (): void => {
  if (customElements.get('sp-status-bar') === undefined)
    customElements.define('sp-status-bar', SpStatusBar);
};
defineSpStatusBar();
