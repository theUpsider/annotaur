// @requirement FR-025 A11Y-001

import type { PopupStore } from '../data/popup-store.js';

export class PpFooter extends HTMLElement {
  #store: PopupStore | null = null;
  #helpOpen = false;
  #lastAction = '';

  set store(next: PopupStore) {
    this.#store = next;
    this.#render();
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }

  #announce(message: string): void {
    this.#lastAction = message;
  }

  #toggleHelp(): void {
    this.#helpOpen = !this.#helpOpen;
    this.#render();
    this.dispatchEvent(
      new CustomEvent('annotaur:footer-help-toggle', {
        detail: { open: this.#helpOpen },
        bubbles: true,
        composed: true,
      }),
    );
  }
  #render(): void {
    if (this.shadowRoot === null) return;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><footer><ann-button class="all" variant="ghost">Open all annotations →</ann-button><button class="keys" type="button" aria-expanded="${this.#helpOpen}" aria-controls="keyboard-help">Keyboard help</button><span>${versionLabel()}</span></footer>${this.#helpOpen ? `<aside id="keyboard-help" role="note"><strong>Shortcuts</strong><span>Enter opens focused rows.</span><span>Arrow keys move recent annotations.</span><span>Alt+O opens options from the header.</span></aside>` : ''}<p class="status" role="status" aria-live="polite">${this.#lastAction}</p>`;
    this.shadowRoot
      .querySelector('.all')
      ?.addEventListener('annotaur:button-click', () => void this.#openAll());
    this.shadowRoot.querySelector('.keys')?.addEventListener('click', () => this.#toggleHelp());
  }
  async #openAll(): Promise<void> {
    try {
      await this.#store?.actions.openSidePanelWithSearch();
      this.#announce('Opening all annotations.');
    } catch (error) {
      this.#announce(error instanceof Error ? error.message : 'Could not open annotations.');
    }
    this.#render();
  }
}

const versionLabel = (): string => {
  return 'v0.1.0';
};

const styles = (): string =>
  `:host{display:block;margin-top:auto}footer{display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid var(--ann-color-border);padding:10px 16px;color:var(--ann-color-text-muted);font-size:12px}.keys{color:var(--ann-color-text-muted);text-decoration:none;background:transparent;border:0;font:inherit;cursor:pointer}.keys:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}aside{display:grid;gap:4px;margin:0 16px 12px;padding:10px;border:1px solid var(--ann-color-border);border-radius:12px;background:var(--ann-color-surface);font-size:12px}.status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`;

if (customElements.get('pp-footer') === undefined) customElements.define('pp-footer', PpFooter);
