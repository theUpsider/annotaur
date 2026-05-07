// @requirement FR-019 FR-024 FR-063 A11Y-001

import { ANNOTATION_COLORS, type AnnotationColor } from '@shared/index.js';
import type { PopupState, PopupStore } from '../data/popup-store.js';

export class PpStats extends HTMLElement {
  #unsubscribe: (() => void) | undefined;
  #lastState: PopupState | null = null;
  #expanded = false;

  set store(next: PopupStore) {
    this.#unsubscribe?.();
    this.#unsubscribe = next.subscribe((state) => this.#render(state));
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    if (this.#lastState !== null) this.#render(this.#lastState);
  }

  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }

  #canShowDetails(state: PopupState): boolean {
    return state.stats.total > 0;
  }

  #toggleDetails(state: PopupState): void {
    this.#expanded = !this.#expanded;
    this.#render(state);
    this.dispatchEvent(
      new CustomEvent('annotaur:stats-detail-toggle', {
        detail: { open: this.#expanded },
        bubbles: true,
        composed: true,
      }),
    );
  }
  #render(state: PopupState): void {
    if (this.shadowRoot === null) return;
    this.#lastState = state;
    const total = Math.max(1, state.stats.total);
    this.shadowRoot.innerHTML = `<style>${styles()}</style><section aria-label="Annotation statistics"><div class="row">${stat('Total', state.stats.total)}${stat('Today', state.stats.today)}${stat('This week', state.stats.thisWeek)}</div><div class="bar" role="list" aria-label="Highlight color distribution">${ANNOTATION_COLORS.map((color) => chip(color, state.stats.byColor[color], total)).join('')}</div><button class="details" type="button" aria-expanded="${this.#expanded}" ${this.#canShowDetails(state) ? '' : 'disabled'}>Color details</button>${this.#expanded ? `<dl>${ANNOTATION_COLORS.map((color) => `<div><dt>${color}</dt><dd>${state.stats.byColor[color]}</dd></div>`).join('')}</dl>` : ''}<p class="summary">${summary(state)}</p></section>`;
    this.shadowRoot
      .querySelector('.details')
      ?.addEventListener('click', () => this.#toggleDetails(state));
  }
}

const stat = (label: string, value: number): string =>
  `<article aria-label="${label}: ${value}"><strong>${value}</strong><span>${label}</span></article>`;
const chip = (color: AnnotationColor, count: number, total: number): string =>
  `<ann-color-chip role="listitem" aria-label="${color} highlights: ${count}" color="${color}" style="--pp-grow:${count / total}" title="${color}: ${count}"></ann-color-chip>`;
const summary = (state: PopupState): string => {
  if (state.stats.total === 0) return 'No highlights saved yet.';
  const leader = ANNOTATION_COLORS.map(
    (color) => [color, state.stats.byColor[color]] as const,
  ).sort((left, right) => right[1] - left[1])[0];
  return leader === undefined || leader[1] === 0
    ? 'Color distribution will appear after your first highlight.'
    : `${leader[0]} is your most-used color.`;
};
const styles = (): string =>
  `:host{display:block;padding:8px 16px}section{border:1px solid var(--ann-color-border);border-radius:18px;padding:12px;background:linear-gradient(135deg,color-mix(in srgb,var(--ann-color-surface) 94%,var(--ann-color-primary)),var(--ann-color-surface));box-shadow:var(--ann-shadow-sm)}.row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}article{display:grid;gap:2px}strong{font-size:24px;letter-spacing:-.05em}span{font-size:11px;color:var(--ann-color-text-muted);text-transform:uppercase;letter-spacing:.08em}.bar{height:12px;display:flex;gap:3px;margin-top:12px;border-radius:999px;overflow:hidden}ann-color-chip{min-width:8px;flex:calc(var(--pp-grow) * 100) 1 8px}.details{margin-top:8px;border:0;background:transparent;color:var(--ann-color-primary);font:inherit;font-size:12px;padding:0;cursor:pointer}dl{display:grid;grid-template-columns:repeat(2,1fr);gap:4px;margin:8px 0 0}dl div{display:flex;justify-content:space-between;gap:8px;font-size:12px}.summary{margin:8px 0 0;color:var(--ann-color-text-muted);font-size:12px}`;

if (customElements.get('pp-stats') === undefined) customElements.define('pp-stats', PpStats);
