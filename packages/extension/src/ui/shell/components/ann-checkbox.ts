// @requirement NFR-001

export function getAnnCheckboxStyles(): string {
  return `:host{display:inline-flex;font-family:var(--ann-font-family)}label{display:inline-flex;align-items:center;gap:var(--ann-space-sm);color:var(--ann-color-text);cursor:pointer;user-select:none}input{position:absolute;opacity:0;inline-size:1px;block-size:1px}.box{inline-size:18px;block-size:18px;border:1.5px solid var(--ann-color-border-strong);border-radius:var(--ann-radius-sm);display:grid;place-items:center;background:var(--ann-color-surface);transition:background var(--ann-motion-fast),border-color var(--ann-motion-fast),box-shadow var(--ann-motion-fast)}.mark{inline-size:10px;block-size:6px;border-left:2px solid var(--ann-color-primary-text);border-bottom:2px solid var(--ann-color-primary-text);transform:rotate(-45deg) scale(0);transition:transform var(--ann-motion-fast) var(--ann-easing-emphasized)}input:checked+.box{background:var(--ann-color-primary);border-color:var(--ann-color-primary)}input:checked+.box .mark{transform:rotate(-45deg) scale(1)}input:focus-visible+.box{outline:3px solid var(--ann-color-focus);outline-offset:2px}input:disabled~slot,label:has(input:disabled){opacity:.58;cursor:not-allowed}`;
}

export class AnnCheckbox extends HTMLElement {
  static observedAttributes = ['checked', 'disabled', 'name', 'value'];
  #input: HTMLInputElement | null = null;
  #onChange = (): void => {
    if (this.#input === null) return;
    this.toggleAttribute('checked', this.#input.checked);
    this.#sync();
    this.dispatchEvent(
      new CustomEvent('annotaur:change', {
        bubbles: true,
        composed: true,
        detail: { checked: this.checked, value: this.value },
      }),
    );
  };

  get checked(): boolean {
    return this.hasAttribute('checked');
  }
  set checked(value: boolean) {
    this.toggleAttribute('checked', value);
  }
  get value(): string {
    return this.getAttribute('value') ?? 'on';
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  disconnectedCallback(): void {
    this.#input?.removeEventListener('change', this.#onChange);
  }
  attributeChangedCallback(): void {
    this.#sync();
  }

  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnCheckboxStyles()}</style><label><input type="checkbox"><span class="box" aria-hidden="true"><span class="mark"></span></span><slot></slot></label>`;
    this.#input = this.shadowRoot!.querySelector('input');
    this.#input?.addEventListener('change', this.#onChange);
    this.#sync();
  }

  #sync(): void {
    if (this.#input === null) return;
    this.#input.checked = this.checked;
    this.#input.disabled = this.hasAttribute('disabled');
    this.#input.name = this.getAttribute('name') ?? '';
    this.#input.value = this.value;
    this.setAttribute('role', 'checkbox');
    this.setAttribute('aria-checked', String(this.checked));
    this.setAttribute('aria-disabled', String(this.hasAttribute('disabled')));
  }
}

export function defineAnnCheckbox(): void {
  if (customElements.get('ann-checkbox') === undefined)
    customElements.define('ann-checkbox', AnnCheckbox);
}
defineAnnCheckbox();
