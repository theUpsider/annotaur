// @requirement NFR-001

import './ann-icon.js';

type ToastVariant = 'info' | 'success' | 'warning' | 'error';
const VARIANTS: readonly ToastVariant[] = ['info', 'success', 'warning', 'error'];

export function getAnnToastStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family);transition:opacity var(--ann-motion-normal),transform var(--ann-motion-normal);opacity:1;transform:translateY(0)}:host([closing]){opacity:0;transform:translateY(-6px)}.toast{display:grid;grid-template-columns:auto 1fr auto;gap:var(--ann-space-sm);align-items:start;inline-size:min(360px,calc(100vw - 32px));padding:12px;border:1px solid var(--ann-color-border);border-radius:var(--ann-radius-lg);background:var(--ann-color-surface-raised);color:var(--ann-color-text);box-shadow:var(--ann-shadow-md)}.icon{margin-top:2px}.info .icon{color:var(--ann-color-primary)}.success .icon{color:var(--ann-accent-green-border)}.warning .icon{color:var(--ann-accent-orange-border)}.error .icon{color:var(--ann-color-danger)}.message{font-size:var(--ann-font-size-sm);line-height:var(--ann-line-height-normal)}button{inline-size:28px;block-size:28px;border:0;border-radius:var(--ann-radius-full);background:transparent;color:var(--ann-color-text-muted);cursor:pointer;display:grid;place-items:center}button:hover{background:color-mix(in srgb,var(--ann-color-text) 8%,transparent);color:var(--ann-color-text)}button:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:1px}`;
}

export class AnnToast extends HTMLElement {
  static observedAttributes = ['variant', 'auto-dismiss-ms', 'closing'];
  #timer: ReturnType<typeof setTimeout> | null = null;
  #button: HTMLButtonElement | null = null;
  #onClose = (): void => this.dismiss();
  #onTransitionEnd = (): void => {
    if (this.hasAttribute('closing')) this.remove();
  };

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
    this.#startTimer();
  }
  disconnectedCallback(): void {
    this.#clearTimer();
    this.#button?.removeEventListener('click', this.#onClose);
    this.removeEventListener('transitionend', this.#onTransitionEnd);
  }
  attributeChangedCallback(name: string): void {
    if (name === 'auto-dismiss-ms') this.#startTimer();
    this.#sync();
  }
  dismiss(): void {
    if (this.hasAttribute('closing')) return;
    this.#clearTimer();
    this.setAttribute('closing', '');
    this.dispatchEvent(
      new CustomEvent('annotaur:toast-dismiss', {
        bubbles: true,
        composed: true,
        detail: { variant: this.#variant() },
      }),
    );
    setTimeout(() => {
      if (this.isConnected && this.hasAttribute('closing')) this.remove();
    }, 260);
  }
  #variant(): ToastVariant {
    const value = this.getAttribute('variant');
    return VARIANTS.includes(value as ToastVariant) ? (value as ToastVariant) : 'info';
  }
  #autoDismissMs(): number {
    const value = Number(this.getAttribute('auto-dismiss-ms') ?? '5000');
    return Number.isFinite(value) && value >= 0 ? value : 5000;
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnToastStyles()}</style><div class="toast" role="status"><ann-icon class="icon" size="md"></ann-icon><div class="message"><slot></slot></div><button type="button" aria-label="Dismiss notification"><ann-icon name="cross" size="sm"></ann-icon></button></div>`;
    this.#button = this.shadowRoot!.querySelector('button');
    this.#button?.addEventListener('click', this.#onClose);
    this.addEventListener('transitionend', this.#onTransitionEnd);
    this.#sync();
  }
  #sync(): void {
    const toast = this.shadowRoot?.querySelector('.toast');
    const icon = this.shadowRoot?.querySelector('ann-icon');
    if (toast === null || toast === undefined || icon === null || icon === undefined) return;
    const variant = this.#variant();
    toast.className = `toast ${variant}`;
    icon.setAttribute('name', variant === 'success' ? 'check' : variant);
    toast.setAttribute('role', variant === 'error' ? 'alert' : 'status');
  }
  #startTimer(): void {
    this.#clearTimer();
    const ms = this.#autoDismissMs();
    if (ms > 0 && this.isConnected) this.#timer = setTimeout(() => this.dismiss(), ms);
  }
  #clearTimer(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }
}

export function defineAnnToast(): void {
  if (customElements.get('ann-toast') === undefined) customElements.define('ann-toast', AnnToast);
}
defineAnnToast();
