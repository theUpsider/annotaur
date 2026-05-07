// @requirement NFR-001

import './ann-icon.js';
import './ann-input.js';
import type { AnnInput } from './ann-input.js';

export function getAnnSearchBarStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family)}.bar{position:relative;display:grid;align-items:center}.icon{position:absolute;left:12px;color:var(--ann-color-text-muted);z-index:1}ann-input{--ann-search-pad:36px}.clear{position:absolute;right:6px;inline-size:28px;block-size:28px;border:0;border-radius:var(--ann-radius-full);background:transparent;color:var(--ann-color-text-muted);cursor:pointer;display:grid;place-items:center}.clear:hover{background:color-mix(in srgb,var(--ann-color-text) 8%,transparent);color:var(--ann-color-text)}.clear:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:1px}`;
}

export class AnnSearchBar extends HTMLElement {
  static observedAttributes = ['placeholder', 'value'];
  #timer: ReturnType<typeof setTimeout> | null = null;
  #input: AnnInput | null = null;
  #onInput = (event: Event): void => {
    event.stopPropagation();
    this.#schedule();
    this.#sync();
  };
  #onClear = (): void => {
    this.value = '';
    this.#dispatch();
    this.#sync();
  };
  get value(): string {
    return this.#input?.value ?? this.getAttribute('value') ?? '';
  }
  set value(next: string) {
    this.setAttribute('value', next);
    if (this.#input !== null) this.#input.value = next;
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  disconnectedCallback(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#input?.removeEventListener('annotaur:input', this.#onInput);
    this.shadowRoot?.querySelector('button')?.removeEventListener('click', this.#onClear);
  }
  attributeChangedCallback(): void {
    this.#sync();
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnSearchBarStyles()}</style><div class="bar"><ann-icon class="icon" name="search" size="sm"></ann-icon><ann-input type="search" label="Search" placeholder="Search annotations"></ann-input><button class="clear" type="button" aria-label="Clear search"><ann-icon name="cross" size="sm"></ann-icon></button></div>`;
    this.#input = this.shadowRoot!.querySelector('ann-input');
    this.#input?.addEventListener('annotaur:input', this.#onInput);
    this.shadowRoot!.querySelector('button')?.addEventListener('click', this.#onClear);
    this.#sync();
  }
  #sync(): void {
    if (this.#input === null) return;
    this.#input.value = this.getAttribute('value') ?? this.#input.value;
    this.#input.setAttribute(
      'placeholder',
      this.getAttribute('placeholder') ?? 'Search annotations',
    );
    const clear = this.shadowRoot!.querySelector<HTMLButtonElement>('.clear')!;
    clear.hidden = this.value.length === 0;
  }
  #schedule(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#dispatch(), 200);
  }
  #dispatch(): void {
    this.dispatchEvent(
      new CustomEvent('annotaur:search', {
        bubbles: true,
        composed: true,
        detail: { query: this.value },
      }),
    );
  }
}

export function defineAnnSearchBar(): void {
  if (customElements.get('ann-search-bar') === undefined)
    customElements.define('ann-search-bar', AnnSearchBar);
}
defineAnnSearchBar();
