// @requirement NFR-001

export function getAnnSelectStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family)}.wrap{position:relative}select{box-sizing:border-box;width:100%;height:38px;border:1px solid var(--ann-color-border);border-radius:var(--ann-radius-md);background:var(--ann-color-surface);color:var(--ann-color-text);font:inherit;padding:0 34px 0 12px;appearance:none;cursor:pointer;transition:border-color var(--ann-motion-fast),box-shadow var(--ann-motion-fast)}select:hover:not(:disabled){border-color:var(--ann-color-border-strong)}select:focus{outline:0;border-color:var(--ann-color-focus);box-shadow:0 0 0 3px color-mix(in srgb,var(--ann-color-focus) 28%,transparent)}select:disabled{opacity:.58;cursor:not-allowed}.chev{position:absolute;right:10px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--ann-color-text-muted)}.source{display:none}`;
}

export class AnnSelect extends HTMLElement {
  static observedAttributes = ['value', 'disabled', 'name'];
  #select: HTMLSelectElement | null = null;
  #slot: HTMLSlotElement | null = null;
  #onChange = (): void => {
    if (this.#select === null) return;
    this.setAttribute('value', this.#select.value);
    this.dispatchEvent(
      new CustomEvent('annotaur:change', {
        bubbles: true,
        composed: true,
        detail: { value: this.value, name: this.getAttribute('name') },
      }),
    );
  };
  #onSlot = (): void => this.#mirrorOptions();
  get value(): string {
    return this.#select?.value ?? this.getAttribute('value') ?? '';
  }
  set value(next: string) {
    this.setAttribute('value', next);
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  disconnectedCallback(): void {
    this.#select?.removeEventListener('change', this.#onChange);
    this.#slot?.removeEventListener('slotchange', this.#onSlot);
  }
  attributeChangedCallback(): void {
    this.#sync();
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnSelectStyles()}</style><div class="wrap"><select></select><span class="chev">⌄</span></div><span class="source"><slot></slot></span>`;
    this.#select = this.shadowRoot!.querySelector('select');
    this.#slot = this.shadowRoot!.querySelector('slot');
    this.#select?.addEventListener('change', this.#onChange);
    this.#slot?.addEventListener('slotchange', this.#onSlot);
    this.#mirrorOptions();
  }
  #mirrorOptions(): void {
    if (this.#select === null) return;
    this.#select.replaceChildren();
    for (const option of Array.from(this.querySelectorAll('option'))) {
      this.#select.append(option.cloneNode(true));
    }
    this.#sync();
  }
  #sync(): void {
    if (this.#select === null) return;
    this.#select.disabled = this.hasAttribute('disabled');
    this.#select.name = this.getAttribute('name') ?? '';
    const attrValue = this.getAttribute('value');
    if (attrValue !== null) this.#select.value = attrValue;
  }
}

export function defineAnnSelect(): void {
  if (customElements.get('ann-select') === undefined)
    customElements.define('ann-select', AnnSelect);
}
defineAnnSelect();
