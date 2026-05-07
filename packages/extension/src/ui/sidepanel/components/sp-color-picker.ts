// @requirement FR-002 A11Y-001 A11Y-006

import { ANNOTATION_COLORS, type AnnotationColor } from '@shared/index.js';

export class SpColorPicker extends HTMLElement {
  static observedAttributes = ['value'];
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  attributeChangedCallback(): void {
    this.#render();
  }
  get value(): AnnotationColor | null {
    const value = this.getAttribute('value');
    return ANNOTATION_COLORS.includes(value as AnnotationColor) ? (value as AnnotationColor) : null;
  }
  #render(): void {
    if (this.shadowRoot === null) return;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><div role="radiogroup" aria-label="Annotation color">${ANNOTATION_COLORS.map((color) => `<button type="button" role="radio" aria-checked="${this.value === color}" data-color="${color}" aria-label="${color}"><ann-color-chip color="${color}"></ann-color-chip><span>${this.value === color ? '✓' : ''}</span></button>`).join('')}</div>`;
    this.shadowRoot.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      button.addEventListener('click', () => this.#choose(button.dataset.color as AnnotationColor));
      button.addEventListener('keydown', (event) =>
        this.#handleKey(event, button.dataset.color as AnnotationColor),
      );
    });
  }
  #handleKey(event: KeyboardEvent, color: AnnotationColor): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.#choose(color);
    }
  }
  #choose(color: AnnotationColor): void {
    this.setAttribute('value', color);
    this.dispatchEvent(
      new CustomEvent('sp-color-change', { bubbles: true, composed: true, detail: { color } }),
    );
  }
}
const styles = (): string =>
  `:host{display:block}div{display:grid;grid-template-columns:repeat(3,44px);gap:10px}button{position:relative;inline-size:44px;block-size:44px;border:1px solid var(--ann-color-border);border-radius:14px;background:var(--ann-color-surface);display:grid;place-items:center;cursor:pointer}button[aria-checked='true']{border-color:var(--ann-color-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--ann-color-primary) 20%,transparent)}button:focus-visible{outline:3px solid var(--ann-color-focus)}span{position:absolute;right:5px;top:2px;font-weight:900}`;
export const defineSpColorPicker = (): void => {
  if (customElements.get('sp-color-picker') === undefined)
    customElements.define('sp-color-picker', SpColorPicker);
};
defineSpColorPicker();
