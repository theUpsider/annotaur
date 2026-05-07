// @requirement FR-024 FR-025 A11Y-001

import type { PopupState, PopupStore, SyncStatus } from '../data/popup-store.js';

export class PpHeader extends HTMLElement {
  #store: PopupStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #statusTitle = '';
  set store(next: PopupStore) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next.subscribe((state) => this.#render(state));
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render(this.#store?.state);
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }
  #openOptions(): void {
    void this.#store?.actions.openOptions();
  }
  #handleSettingsKeydown(event: Event): void {
    if (event instanceof KeyboardEvent && event.key === 'o' && event.altKey) {
      event.preventDefault();
      this.#openOptions();
    }
  }
  #render(state: PopupState | undefined): void {
    if (this.shadowRoot === null) return;
    const sync = state?.syncStatus ?? { state: 'idle' as const };
    this.#statusTitle = describe(sync);
    this.shadowRoot.innerHTML = `<style>${styles()}</style><header aria-label="Annotaur popup header"><div><p class="eyebrow">Private web notes</p><h1>Annotaur</h1></div><div class="actions"><span class="pill ${variant(sync)}" role="status" aria-live="polite" title="${this.#statusTitle}"><span class="dot" aria-hidden="true"></span>${label(sync)}</span><ann-button class="settings" variant="ghost" size="sm" aria-label="Open options" title="Open Annotaur options">⚙</ann-button></div></header>`;
    this.shadowRoot
      .querySelector('.settings')
      ?.addEventListener('annotaur:button-click', () => this.#openOptions());
    this.shadowRoot
      .querySelector('.settings')
      ?.addEventListener('keydown', (event) => this.#handleSettingsKeydown(event));
  }
}

const label = (sync: SyncStatus): string => {
  if (sync.state === 'syncing') return 'Syncing';
  if (sync.state === 'error') return sync.error === undefined ? 'Sync issue' : 'Sync issue';
  return sync.lastSyncedAt === undefined ? 'Local' : 'Synced';
};
const describe = (sync: SyncStatus): string => {
  if (sync.state === 'error') return sync.error ?? 'Synchronization needs attention';
  if (sync.state === 'syncing') return 'Synchronization is currently running';
  if (sync.lastSyncedAt !== undefined)
    return `Last synced ${new Date(sync.lastSyncedAt).toLocaleString()}`;
  return 'Annotations are stored locally';
};
const variant = (sync: SyncStatus): string =>
  sync.state === 'error' ? 'error' : sync.state === 'syncing' ? 'warning' : 'info';
const styles = (): string =>
  `:host{display:block}header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 16px 8px}h1{margin:0;font-size:22px;letter-spacing:-.04em}.eyebrow{margin:0 0 2px;color:var(--ann-color-text-muted);font-size:11px;text-transform:uppercase;letter-spacing:.14em}.actions{display:flex;align-items:center;gap:8px}.pill{border-radius:999px;padding:4px 8px;font-size:11px;font-weight:700;border:1px solid var(--ann-color-border);display:inline-flex;align-items:center;gap:5px}.dot{width:6px;height:6px;border-radius:999px;background:currentColor}.info{background:color-mix(in srgb,var(--ann-color-primary) 12%,transparent)}.warning{background:color-mix(in srgb,var(--ann-color-warning) 18%,transparent)}.error{background:color-mix(in srgb,var(--ann-color-danger) 16%,transparent);color:var(--ann-color-danger)}`;

if (customElements.get('pp-header') === undefined) customElements.define('pp-header', PpHeader);
