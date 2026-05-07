// @requirement FR-003 NFR-001

import type { AnnotationColor } from '@shared/annotation.js';

const COLORS: readonly AnnotationColor[] = ['yellow', 'red', 'green', 'blue', 'orange', 'purple'];

export function getAnnColorChipStyles(): string {
  return `:host{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle}.chip{inline-size:14px;block-size:14px;border-radius:var(--ann-radius-full);background:var(--ann-chip-bg);border:1.5px solid var(--ann-chip-border);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--ann-color-surface) 45%,transparent);transition:transform var(--ann-motion-fast),box-shadow var(--ann-motion-fast)}:host(:hover) .chip{transform:scale(1.08);box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--ann-color-surface) 45%,transparent),var(--ann-shadow-sm)}`;
}

export class AnnColorChip extends HTMLElement {
  static observedAttributes = ['color', 'aria-label'];
  connectedCallback(): void {
    if (this.shadowRoot === null) {
      this.attachShadow({ mode: 'open' });
    }
    this.#render();
  }
  attributeChangedCallback(): void {
    this.#sync();
  }
  #color(): AnnotationColor {
    const value = this.getAttribute('color');
    return COLORS.includes(value as AnnotationColor) ? (value as AnnotationColor) : 'yellow';
  }
  #render(): void {
    if (this.shadowRoot === null) {
      return;
    }
    this.shadowRoot.innerHTML = `<style>${getAnnColorChipStyles()}</style><span class="chip" role="img" part="chip"></span>`;
    this.#sync();
  }
  #sync(): void {
    const color = this.#color();
    this.style.setProperty('--ann-chip-bg', `var(--ann-accent-${color}-bg)`);
    this.style.setProperty('--ann-chip-border', `var(--ann-accent-${color}-border)`);
    const chip = this.shadowRoot?.querySelector('.chip');
    if (chip !== null && chip !== undefined)
      chip.setAttribute('aria-label', this.getAttribute('aria-label') ?? `${color} annotation`);
  }
}

export function defineAnnColorChip(): void {
  if (customElements.get('ann-color-chip') === undefined) {
    customElements.define('ann-color-chip', AnnColorChip);
  }
}
defineAnnColorChip();
