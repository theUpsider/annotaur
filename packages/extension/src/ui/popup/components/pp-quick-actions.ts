// @requirement FR-020 FR-021 FR-022 FR-059 A11Y-001

import type { HistoryStateSnapshot } from '@shared/index.js';

import type { PopupState, PopupStore } from '../data/popup-store.js';

export class PpQuickActions extends HTMLElement {
  #store: PopupStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #historyUnsubscribe: (() => void) | undefined;
  #historyInitialized = false;
  #busyAction: 'annotate' | 'panel' | 'search' | 'undo' | 'redo' | null = null;
  #history: HistoryStateSnapshot = { canUndo: false, canRedo: false, depth: 0, redoDepth: 0 };
  #status = '';
  set store(next: PopupStore) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next.subscribe((state) => this.#render(state));
    if (this.isConnected) void this.#probe();
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    void this.#probe();
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
    this.#historyUnsubscribe?.();
  }
  #render(state: PopupState): void {
    if (this.shadowRoot === null) return;
    const sideLabel = state.sidePanelOpen ? 'Close side panel' : 'Open side panel';
    this.shadowRoot.innerHTML = `<style>${styles()}</style><section aria-label="Quick actions"><ann-button class="annotate" variant="primary" size="lg" ${state.hasSelection ? '' : 'disabled'} ${this.#busyAction === 'annotate' ? 'loading' : ''}>Annotate selection</ann-button><ann-button class="global" variant="secondary">Search all annotations</ann-button><ann-button class="panel" variant="secondary" ${this.#busyAction === 'panel' ? 'loading' : ''}>${sideLabel}</ann-button><ann-button class="search" variant="ghost" ${this.#busyAction === 'search' ? 'loading' : ''}>Side panel search</ann-button><ann-button class="undo" variant="ghost" title="${this.#history.undoDescription ?? 'Nothing to undo'}" ${this.#history.canUndo ? '' : 'disabled'} ${this.#busyAction === 'undo' ? 'loading' : ''}>↶ Undo</ann-button><ann-button class="redo" variant="ghost" title="${this.#history.redoDescription ?? 'Nothing to redo'}" ${this.#history.canRedo ? '' : 'disabled'} ${this.#busyAction === 'redo' ? 'loading' : ''}>↷ Redo</ann-button><button class="reprobe" type="button" aria-label="Check active page selection again">↻</button><p class="hint" id="selection-hint">${state.hasSelection ? truncate(state.selectionSnippet ?? 'Selection ready') : 'Select text on the page to annotate it quickly.'}</p><p class="status" role="status" aria-live="polite">${this.#status}</p></section>`;
    this.#wire('.annotate', 'annotate', () => this.#store?.actions.annotateSelection());
    this.#wire('.panel', 'panel', () => this.#store?.actions.toggleSidePanel());
    this.#wire('.search', 'search', () => this.#store?.actions.openSidePanelWithSearch());
    this.shadowRoot.querySelector('.global')?.addEventListener('annotaur:button-click', () => {
      this.#store?.actions.showGlobalSearch();
    });
    this.shadowRoot.querySelector('.undo')?.addEventListener('annotaur:button-click', (event) => {
      event.stopPropagation();
      void this.#run('undo', () => this.#historyAction('undo'));
    });
    this.shadowRoot.querySelector('.redo')?.addEventListener('annotaur:button-click', (event) => {
      event.stopPropagation();
      void this.#run('redo', () => this.#historyAction('redo'));
    });
    this.shadowRoot.querySelector('.reprobe')?.addEventListener('click', () => void this.#probe());
    this.#ensureHistorySubscription();
  }
  #wire(
    selector: string,
    action: 'annotate' | 'panel' | 'search' | 'undo' | 'redo',
    handler: () => Promise<void> | void | undefined,
  ): void {
    this.shadowRoot?.querySelector(selector)?.addEventListener('annotaur:button-click', () => {
      void this.#run(action, handler);
    });
  }
  async #run(
    action: 'annotate' | 'panel' | 'search' | 'undo' | 'redo',
    handler: () => Promise<void> | void | undefined,
  ): Promise<void> {
    this.#busyAction = action;
    this.#status = '';
    this.#render(this.#store!.state);
    try {
      await handler();
      this.#status =
        action === 'annotate'
          ? 'Annotation request sent.'
          : action === 'undo' || action === 'redo'
            ? this.#status
            : 'Panel request sent.';
    } catch (error) {
      this.#status = error instanceof Error ? error.message : 'Action failed.';
      this.dispatchEvent(
        new CustomEvent('annotaur:toast', {
          detail: { message: this.#status, variant: 'error' },
          bubbles: true,
          composed: true,
        }),
      );
    } finally {
      this.#busyAction = null;
      this.#render(this.#store!.state);
    }
  }
  async #probe(): Promise<void> {
    try {
      await this.#store?.actions.probeSelection();
      this.#status = this.#store?.state.hasSelection
        ? 'Selection detected.'
        : 'No active selection.';
    } catch (error) {
      this.#status = error instanceof Error ? error.message : 'Selection check failed.';
    }
    if (this.#store !== null) this.#render(this.#store.state);
  }
  #ensureHistorySubscription(): void {
    if (this.#historyInitialized) return;
    this.#historyInitialized = true;
    this.#historyUnsubscribe = this.#store?.client.subscribe?.((event) => {
      if (event.type === 'history.changed') {
        this.#history = event.snapshot;
        if (this.#store !== null) this.#render(this.#store.state);
      }
    });
    void this.#store?.client
      .send({ type: 'history.getState' })
      .then((response) => {
        if (response.type === 'history.getState') {
          this.#history = response.snapshot;
          if (this.#store !== null) this.#render(this.#store.state);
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
    this.#status = response.ok
      ? `${action === 'undo' ? 'Undid' : 'Redid'}: ${description}`
      : description;
  }
}

const truncate = (value: string): string => (value.length > 72 ? `${value.slice(0, 69)}…` : value);
const styles = (): string =>
  `:host{display:block;padding:8px 16px}section{display:grid;grid-template-columns:1fr 1fr auto;gap:8px}.annotate,.global{grid-column:1/-1}.hint,.status{grid-column:1/-1;margin:2px 0 0;color:var(--ann-color-text-muted);font-size:12px;line-height:1.4}.status{min-height:1em}.search,.undo,.redo{justify-self:stretch}.reprobe{border:1px solid var(--ann-color-border);border-radius:10px;background:var(--ann-color-surface);color:var(--ann-color-text);cursor:pointer}.reprobe:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}`;

if (customElements.get('pp-quick-actions') === undefined)
  customElements.define('pp-quick-actions', PpQuickActions);
