// @requirement NFR-001

let textareaId = 0;

export function getAnnTextareaStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family)}.field{display:grid;gap:var(--ann-space-xs,4px)}label{font-size:var(--ann-font-size-sm);font-weight:var(--ann-font-weight-medium);color:var(--ann-color-text)}textarea{box-sizing:border-box;width:100%;min-height:72px;resize:vertical;border:1px solid var(--ann-color-border);border-radius:var(--ann-radius-md);background:var(--ann-color-surface);color:var(--ann-color-text);font:inherit;font-size:var(--ann-font-size-sm);line-height:var(--ann-line-height-normal);padding:10px 12px;transition:border-color var(--ann-motion-fast),box-shadow var(--ann-motion-fast)}textarea:hover:not(:disabled){border-color:var(--ann-color-border-strong)}textarea:focus{outline:0;border-color:var(--ann-color-focus);box-shadow:0 0 0 3px color-mix(in srgb,var(--ann-color-focus) 28%,transparent)}textarea:disabled{opacity:.58;cursor:not-allowed}.error{font-size:var(--ann-font-size-xs);color:var(--ann-color-danger);min-height:1em}textarea[aria-invalid='true']{border-color:var(--ann-color-danger)}`;
}

export class AnnTextarea extends HTMLElement {
  static observedAttributes = [
    'label',
    'placeholder',
    'value',
    'required',
    'disabled',
    'name',
    'min-rows',
    'max-rows',
    'error',
  ];
  #textarea: HTMLTextAreaElement | null = null;
  #id = `ann-textarea-${++textareaId}`;
  #onInput = (): void => {
    this.#autosize();
    this.#emit('input');
  };
  #onChange = (): void => this.#emit('change');

  get value(): string {
    return this.#textarea?.value ?? this.getAttribute('value') ?? '';
  }

  set value(next: string) {
    this.setAttribute('value', next);
    if (this.#textarea !== null) this.#textarea.value = next;
    this.#autosize();
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }

  disconnectedCallback(): void {
    this.#textarea?.removeEventListener('input', this.#onInput);
    this.#textarea?.removeEventListener('change', this.#onChange);
  }

  attributeChangedCallback(): void {
    this.#sync();
  }

  setCustomValidity(message: string): void {
    this.#textarea?.setCustomValidity(message);
  }

  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnTextareaStyles()}</style><div class="field"><label></label><textarea></textarea><div class="error" role="alert"></div></div>`;
    this.#textarea = this.shadowRoot!.querySelector('textarea');
    this.#textarea?.addEventListener('input', this.#onInput);
    this.#textarea?.addEventListener('change', this.#onChange);
    this.#sync();
  }

  #sync(): void {
    if (this.shadowRoot === null || this.#textarea === null) return;
    const label = this.shadowRoot.querySelector('label')!;
    const error = this.shadowRoot.querySelector('.error')!;
    const errorText = this.getAttribute('error') ?? '';
    label.textContent = this.getAttribute('label') ?? '';
    label.setAttribute('for', this.#id);
    this.#textarea.id = this.#id;
    this.#textarea.placeholder = this.getAttribute('placeholder') ?? '';
    this.#textarea.value = this.getAttribute('value') ?? this.#textarea.value;
    this.#textarea.required = this.hasAttribute('required');
    this.#textarea.disabled = this.hasAttribute('disabled');
    this.#textarea.name = this.getAttribute('name') ?? '';
    error.id = `${this.#id}-error`;
    error.textContent = errorText;
    this.#textarea.setAttribute('aria-invalid', String(errorText.length > 0));
    if (errorText.length > 0) this.#textarea.setAttribute('aria-describedby', error.id);
    else this.#textarea.removeAttribute('aria-describedby');
    this.#autosize();
  }

  #rowsAttr(name: string, fallback: number): number {
    const value = Number(this.getAttribute(name));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  #autosize(): void {
    if (this.#textarea === null) return;
    const min = this.#rowsAttr('min-rows', 2);
    const max = this.#rowsAttr('max-rows', 8);
    const lineHeight = 24;
    const estimated = Math.ceil(
      (this.#textarea.scrollHeight || this.value.split('\n').length * lineHeight) / lineHeight,
    );
    this.#textarea.rows = Math.min(max, Math.max(min, estimated));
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

export function defineAnnTextarea(): void {
  if (customElements.get('ann-textarea') === undefined)
    customElements.define('ann-textarea', AnnTextarea);
}

defineAnnTextarea();
