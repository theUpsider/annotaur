// @requirement NFR-001

const INPUT_TYPES = ['text', 'search', 'password', 'url', 'email', 'number', 'date'] as const;
type AnnInputType = (typeof INPUT_TYPES)[number];
let inputId = 0;

export function getAnnInputStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family)}.field{display:grid;gap:var(--ann-space-xs,4px)}label{font-size:var(--ann-font-size-sm);font-weight:var(--ann-font-weight-medium);color:var(--ann-color-text)}input{box-sizing:border-box;width:100%;height:38px;border:1px solid var(--ann-color-border);border-radius:var(--ann-radius-md);background:var(--ann-color-surface);color:var(--ann-color-text);font:inherit;font-size:var(--ann-font-size-sm);padding:0 12px;transition:border-color var(--ann-motion-fast),box-shadow var(--ann-motion-fast),background var(--ann-motion-fast)}input:hover:not(:disabled){border-color:var(--ann-color-border-strong)}input:focus{outline:0;border-color:var(--ann-color-focus);box-shadow:0 0 0 3px color-mix(in srgb,var(--ann-color-focus) 28%,transparent)}input:disabled{opacity:.58;cursor:not-allowed;background:color-mix(in srgb,var(--ann-color-border) 18%,var(--ann-color-surface))}.error{font-size:var(--ann-font-size-xs);color:var(--ann-color-danger);min-height:1em}input[aria-invalid='true']{border-color:var(--ann-color-danger)}`;
}

export class AnnInput extends HTMLElement {
  static observedAttributes = [
    'type',
    'label',
    'placeholder',
    'value',
    'required',
    'disabled',
    'name',
    'min',
    'max',
    'pattern',
    'error',
  ];
  #input: HTMLInputElement | null = null;
  #id = `ann-input-${++inputId}`;
  #onInput = (): void => this.#emit('input');
  #onChange = (): void => this.#emit('change');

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
    this.#input?.removeEventListener('input', this.#onInput);
    this.#input?.removeEventListener('change', this.#onChange);
  }

  attributeChangedCallback(name: string, _old: string | null, next: string | null): void {
    if (name === 'value' && this.#input !== null && this.#input.value !== (next ?? ''))
      this.#input.value = next ?? '';
    this.#sync();
  }

  setCustomValidity(message: string): void {
    this.#input?.setCustomValidity(message);
  }

  checkValidity(): boolean {
    return this.#input?.checkValidity() ?? true;
  }

  #type(): AnnInputType {
    const value = this.getAttribute('type');
    return INPUT_TYPES.includes(value as AnnInputType) ? (value as AnnInputType) : 'text';
  }

  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnInputStyles()}</style><div class="field"><label></label><input><div class="error" role="alert"></div></div>`;
    this.#input = this.shadowRoot!.querySelector('input');
    this.#input?.addEventListener('input', this.#onInput);
    this.#input?.addEventListener('change', this.#onChange);
    this.#sync();
  }

  #sync(): void {
    if (this.shadowRoot === null || this.#input === null) return;
    const label = this.shadowRoot.querySelector('label')!;
    const error = this.shadowRoot.querySelector('.error')!;
    const errorText = this.getAttribute('error') ?? '';
    label.textContent = this.getAttribute('label') ?? '';
    label.setAttribute('for', this.#id);
    this.#input.id = this.#id;
    this.#input.type = this.#type();
    this.#input.placeholder = this.getAttribute('placeholder') ?? '';
    this.#input.value = this.getAttribute('value') ?? this.#input.value;
    this.#input.required = this.hasAttribute('required');
    this.#input.disabled = this.hasAttribute('disabled');
    for (const attr of ['name', 'min', 'max', 'pattern']) {
      const value = this.getAttribute(attr);
      if (value === null) this.#input.removeAttribute(attr);
      else this.#input.setAttribute(attr, value);
    }
    error.id = `${this.#id}-error`;
    error.textContent = errorText;
    this.#input.setAttribute('aria-invalid', String(errorText.length > 0));
    if (errorText.length > 0) this.#input.setAttribute('aria-describedby', error.id);
    else this.#input.removeAttribute('aria-describedby');
  }

  #emit(type: 'input' | 'change'): void {
    this.setAttribute('value', this.value);
    this.dispatchEvent(
      new CustomEvent(`annotaur:${type}`, {
        bubbles: true,
        composed: true,
        detail: { value: this.value, name: this.getAttribute('name') },
      }),
    );
  }
}

export function defineAnnInput(): void {
  if (customElements.get('ann-input') === undefined) customElements.define('ann-input', AnnInput);
}

defineAnnInput();
