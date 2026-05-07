// @requirement FR-023 FR-025 FR-061 A11Y-001 A11Y-002

import type { Annotation, AnnotationId } from '@shared/index.js';
import type { PopupState, PopupStore } from '../data/popup-store.js';

export class PpRecentList extends HTMLElement {
  #store: PopupStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #activeIndex = 0;
  set store(next: PopupStore) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next.subscribe((state) => this.#render(state));
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }
  #render(state: PopupState): void {
    if (this.shadowRoot === null) return;
    const recent = state.recent.slice(0, 5);
    const body =
      state.recent.length === 0
        ? `<ann-empty-state heading="No annotations yet" description="Create a highlight to see recent activity here."></ann-empty-state>`
        : `<ul role="listbox" aria-label="Five most recent annotations">${recent.map((annotation, index) => row(annotation, index === this.#activeIndex)).join('')}</ul>`;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><section aria-label="Recent annotations"><h2>Recent</h2>${body}</section>`;
    const buttons = [...this.shadowRoot.querySelectorAll<HTMLButtonElement>('button[data-id]')];
    buttons.forEach((button, index) => {
      button.addEventListener('click', () => void this.#activate(button.dataset.id));
      button.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') void this.#activate(button.dataset.id);
        if (event.key === 'ArrowDown') this.#move(index + 1);
        if (event.key === 'ArrowUp') this.#move(index - 1);
        if (event.key === 'Home') this.#move(0);
        if (event.key === 'End') this.#move(buttons.length - 1);
      });
    });
    buttons[this.#activeIndex]?.setAttribute('tabindex', '0');
  }
  async #activate(raw: string | undefined): Promise<void> {
    if (raw === undefined) return;
    await this.#store?.actions.activate(raw as AnnotationId);
    window.close();
  }
  #move(next: number): void {
    const buttons = [
      ...(this.shadowRoot?.querySelectorAll<HTMLButtonElement>('button[data-id]') ?? []),
    ];
    if (buttons.length === 0) return;
    this.#activeIndex = Math.max(0, Math.min(buttons.length - 1, next));
    buttons.forEach((button, index) =>
      button.setAttribute('tabindex', index === this.#activeIndex ? '0' : '-1'),
    );
    buttons[this.#activeIndex]?.focus();
  }
}

const row = (annotation: Annotation, active: boolean): string =>
  `<li role="option" aria-selected="${active}"><button type="button" tabindex="${active ? '0' : '-1'}" data-id="${annotation.id}" aria-label="Open annotation: ${escapeHtml(truncate(annotation.selectedText || annotation.note, 48))}"><ann-color-chip color="${annotation.color}"></ann-color-chip><span class="text">${escapeHtml(truncate(annotation.selectedText || annotation.note, 78))}</span>${annotation.favorite ? '<span class="favorite" aria-label="Favorite">★</span>' : '<span class="favorite empty" aria-hidden="true">☆</span>'}<time datetime="${annotation.updatedAt}">${relative(annotation.updatedAt)}</time></button></li>`;
const truncate = (value: string, length: number): string =>
  value.length > length ? `${value.slice(0, length - 1)}…` : value;
const relative = (iso: string): string => {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};
const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char,
  );
const styles = (): string =>
  `:host{display:block;min-height:0;padding:8px 16px}section{display:grid;gap:8px}h2{margin:0;font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--ann-color-text-muted)}ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}button{width:100%;display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:9px;border:1px solid var(--ann-color-border);border-radius:14px;background:var(--ann-color-surface);color:var(--ann-color-text);padding:9px;text-align:left;cursor:pointer}button:hover,button:focus-visible{border-color:var(--ann-color-focus);box-shadow:0 0 0 3px color-mix(in srgb,var(--ann-color-focus) 18%,transparent);outline:0}.text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}.favorite{color:var(--ann-color-warning);font-size:14px}.favorite.empty{color:var(--ann-color-text-muted);opacity:.45}time{font-size:11px;color:var(--ann-color-text-muted)}`;

if (customElements.get('pp-recent-list') === undefined)
  customElements.define('pp-recent-list', PpRecentList);
