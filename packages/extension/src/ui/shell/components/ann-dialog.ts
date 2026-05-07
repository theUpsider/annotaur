// @requirement NFR-001

import { FocusTrap } from '../a11y/focus-trap.js';

export type DialogCloseReason = 'close' | 'escape' | 'backdrop';

export function getAnnDialogStyles(): string {
  return `:host{font-family:var(--ann-font-family)}.backdrop{position:fixed;inset:0;z-index:2147483646;display:none;align-items:center;justify-content:center;background:var(--ann-color-overlay);padding:var(--ann-space-lg)}:host([open]) .backdrop{display:flex}.panel{box-sizing:border-box;inline-size:min(520px,100%);max-block-size:min(720px,100%);display:grid;grid-template-rows:auto 1fr auto;border:1px solid var(--ann-color-border);border-radius:var(--ann-radius-lg);background:var(--ann-color-surface);color:var(--ann-color-text);box-shadow:var(--ann-shadow-lg);overflow:hidden}.header{padding:var(--ann-space-md) var(--ann-space-lg);font-size:var(--ann-font-size-lg);font-weight:var(--ann-font-weight-bold);border-bottom:1px solid var(--ann-color-border)}.body{padding:var(--ann-space-lg);overflow:auto;line-height:var(--ann-line-height-normal)}.footer{display:flex;gap:var(--ann-space-sm);justify-content:flex-end;padding:var(--ann-space-md) var(--ann-space-lg);border-top:1px solid var(--ann-color-border);background:color-mix(in srgb,var(--ann-color-surface) 88%,var(--ann-color-bg))}.panel:focus{outline:0}.panel:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:3px}`;
}

export class AnnDialog extends HTMLElement {
  static observedAttributes = ['open', 'dismissable'];
  #trap: FocusTrap | null = null;
  #resolver: ((result: { reason: DialogCloseReason }) => void) | null = null;
  #panel: HTMLElement | null = null;
  #onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.#dismissable()) this.close('escape');
    }
  };
  #onBackdrop = (event: MouseEvent): void => {
    if (event.target === this.shadowRoot?.querySelector('.backdrop') && this.#dismissable())
      this.close('backdrop');
  };
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  disconnectedCallback(): void {
    this.#trap?.deactivate();
    this.removeEventListener('keydown', this.#onKeydown);
  }
  attributeChangedCallback(): void {
    this.#sync();
  }
  open(): Promise<{ reason: DialogCloseReason }> {
    this.setAttribute('open', '');
    this.#sync();
    return new Promise((resolve) => {
      this.#resolver = resolve;
    });
  }
  close(reason: DialogCloseReason = 'close'): void {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.#trap?.deactivate();
    const resolve = this.#resolver;
    this.#resolver = null;
    resolve?.({ reason });
    this.dispatchEvent(
      new CustomEvent('annotaur:dialog-close', {
        bubbles: true,
        composed: true,
        detail: { reason },
      }),
    );
  }
  #dismissable(): boolean {
    return this.getAttribute('dismissable') !== 'false';
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnDialogStyles()}</style><div class="backdrop"><section class="panel" role="dialog" aria-modal="true" tabindex="-1"><header class="header"><slot name="header"></slot></header><div class="body"><slot name="body"></slot><slot></slot></div><footer class="footer"><slot name="footer"></slot></footer></section></div>`;
    this.#panel = this.shadowRoot!.querySelector('.panel');
    this.#trap = new FocusTrap(this.#panel!);
    this.shadowRoot!.querySelector('.backdrop')?.addEventListener(
      'click',
      this.#onBackdrop as EventListener,
    );
    this.addEventListener('keydown', this.#onKeydown);
    this.#sync();
  }
  #sync(): void {
    if (this.#panel === null || this.#trap === null) return;
    if (this.hasAttribute('open')) {
      this.#trap.activate();
      if (this.shadowRoot!.activeElement === null) this.#panel.focus();
    }
  }
}

export function defineAnnDialog(): void {
  if (customElements.get('ann-dialog') === undefined)
    customElements.define('ann-dialog', AnnDialog);
}
defineAnnDialog();
