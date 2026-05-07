// @requirement NFR-001

import './ann-icon.js';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';
type ButtonType = 'button' | 'submit' | 'reset';

const VARIANTS: readonly ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];
const SIZES: readonly ButtonSize[] = ['sm', 'md', 'lg'];
const TYPES: readonly ButtonType[] = ['button', 'submit', 'reset'];

export function getAnnButtonStyles(): string {
  return `:host{display:inline-flex}.button{box-sizing:border-box;border:1px solid transparent;border-radius:var(--ann-radius-md,8px);font:inherit;font-family:var(--ann-font-family);font-weight:var(--ann-font-weight-semibold,600);display:inline-flex;align-items:center;justify-content:center;gap:var(--ann-space-sm,8px);cursor:pointer;transition:background var(--ann-motion-fast,150ms) var(--ann-easing-standard),border-color var(--ann-motion-fast,150ms),transform var(--ann-motion-fast,150ms),box-shadow var(--ann-motion-fast,150ms);min-width:0}.button:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}.button:hover:not(:disabled){transform:translateY(-1px);box-shadow:var(--ann-shadow-sm)}.button:active:not(:disabled){transform:translateY(0)}.button:disabled{opacity:.56;cursor:not-allowed}.primary{background:var(--ann-color-primary);color:var(--ann-color-primary-text)}.primary:hover:not(:disabled){background:var(--ann-color-primary-hover)}.secondary{background:var(--ann-color-surface);color:var(--ann-color-text);border-color:var(--ann-color-border)}.secondary:hover:not(:disabled){border-color:var(--ann-color-border-strong)}.ghost{background:transparent;color:var(--ann-color-text)}.ghost:hover:not(:disabled){background:color-mix(in srgb,var(--ann-color-text) 8%,transparent)}.danger{background:var(--ann-color-danger);color:var(--ann-color-danger-text)}.sm{height:30px;padding:0 10px;font-size:var(--ann-font-size-xs)}.md{height:38px;padding:0 14px;font-size:var(--ann-font-size-sm)}.lg{height:46px;padding:0 18px;font-size:var(--ann-font-size-md)}.spinner{animation:ann-spin .8s linear infinite}@keyframes ann-spin{to{transform:rotate(360deg)}}::slotted([slot='icon-left']),::slotted([slot='icon-right']){display:inline-flex}`;
}

export class AnnButton extends HTMLElement {
  static observedAttributes = ['variant', 'size', 'disabled', 'type', 'loading'];
  #button: HTMLButtonElement | null = null;
  #onClick = (event: MouseEvent): void => {
    if (this.disabled || this.loading) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    this.dispatchEvent(new CustomEvent('annotaur:button-click', { bubbles: true, composed: true }));
  };

  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }

  get loading(): boolean {
    return this.hasAttribute('loading');
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) {
      this.attachShadow({ mode: 'open' });
    }
    this.#render();
  }

  disconnectedCallback(): void {
    this.#button?.removeEventListener('click', this.#onClick);
  }

  attributeChangedCallback(): void {
    this.#sync();
  }

  #variant(): ButtonVariant {
    const value = this.getAttribute('variant');
    return VARIANTS.includes(value as ButtonVariant) ? (value as ButtonVariant) : 'primary';
  }

  #size(): ButtonSize {
    const value = this.getAttribute('size');
    return SIZES.includes(value as ButtonSize) ? (value as ButtonSize) : 'md';
  }

  #type(): ButtonType {
    const value = this.getAttribute('type');
    return TYPES.includes(value as ButtonType) ? (value as ButtonType) : 'button';
  }

  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnButtonStyles()}</style><button part="button"><slot name="icon-left"></slot><span class="loading-slot" aria-hidden="true"></span><slot></slot><slot name="icon-right"></slot></button>`;
    this.#button = this.shadowRoot!.querySelector('button');
    this.#button?.addEventListener('click', this.#onClick);
    this.#sync();
  }

  #sync(): void {
    if (this.#button === null) {
      return;
    }
    this.#button.className = `button ${this.#variant()} ${this.#size()}`;
    this.#button.type = this.#type();
    this.#button.disabled = this.disabled || this.loading;
    this.#button.setAttribute('aria-disabled', String(this.disabled || this.loading));
    const loadingSlot = this.shadowRoot!.querySelector('.loading-slot');
    if (loadingSlot !== null) {
      loadingSlot.innerHTML = this.loading
        ? '<ann-icon class="spinner" name="sync" size="sm" aria-label="Loading"></ann-icon>'
        : '';
    }
  }
}

export function defineAnnButton(): void {
  if (customElements.get('ann-button') === undefined) {
    customElements.define('ann-button', AnnButton);
  }
}

defineAnnButton();
