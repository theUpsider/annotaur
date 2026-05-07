// @requirement NFR-001

export function getAnnRadioStyles(): string {
  return `:host{display:inline-flex;font-family:var(--ann-font-family)}label{display:inline-flex;align-items:center;gap:var(--ann-space-sm);color:var(--ann-color-text);cursor:pointer;user-select:none}input{position:absolute;opacity:0;inline-size:1px;block-size:1px}.dotbox{inline-size:18px;block-size:18px;border:1.5px solid var(--ann-color-border-strong);border-radius:var(--ann-radius-full);display:grid;place-items:center;background:var(--ann-color-surface);transition:background var(--ann-motion-fast),border-color var(--ann-motion-fast),box-shadow var(--ann-motion-fast)}.dot{inline-size:9px;block-size:9px;border-radius:var(--ann-radius-full);background:var(--ann-color-primary);transform:scale(0);transition:transform var(--ann-motion-fast) var(--ann-easing-emphasized)}input:checked+.dotbox{border-color:var(--ann-color-primary)}input:checked+.dotbox .dot{transform:scale(1)}input:focus-visible+.dotbox{outline:3px solid var(--ann-color-focus);outline-offset:2px}label:has(input:disabled){opacity:.58;cursor:not-allowed}`;
}

export class AnnRadio extends HTMLElement {
  static observedAttributes = ['checked', 'disabled', 'name', 'value'];
  #input: HTMLInputElement | null = null;
  #onChange = (): void => {
    if (this.#input === null || !this.#input.checked) return;
    this.#uncheckGroup();
    this.setAttribute('checked', '');
    this.#sync();
    this.dispatchEvent(
      new CustomEvent('annotaur:change', {
        bubbles: true,
        composed: true,
        detail: { checked: true, value: this.value },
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
    this.shadowRoot!.innerHTML = `<style>${getAnnRadioStyles()}</style><label><input type="radio"><span class="dotbox" aria-hidden="true"><span class="dot"></span></span><slot></slot></label>`;
    this.#input = this.shadowRoot!.querySelector('input');
    this.#input?.addEventListener('change', this.#onChange);
    this.#sync();
  }
  #uncheckGroup(): void {
    const name = this.getAttribute('name');
    if (name === null || this.parentElement === null) return;
    for (const radio of Array.from(this.parentElement.querySelectorAll('ann-radio[name]'))) {
      if (radio !== this && radio.getAttribute('name') === name) radio.removeAttribute('checked');
    }
  }
  #sync(): void {
    if (this.#input === null) return;
    this.#input.checked = this.checked;
    this.#input.disabled = this.hasAttribute('disabled');
    this.#input.name = this.getAttribute('name') ?? '';
    this.#input.value = this.value;
    this.setAttribute('role', 'radio');
    this.setAttribute('aria-checked', String(this.checked));
    this.setAttribute('aria-disabled', String(this.hasAttribute('disabled')));
  }
}

export function defineAnnRadio(): void {
  if (customElements.get('ann-radio') === undefined) customElements.define('ann-radio', AnnRadio);
}
defineAnnRadio();
