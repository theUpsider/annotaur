// @requirement FR-002 FR-007 FR-008 FR-012 A11Y-001 A11Y-003

import {
  ANNOTATION_COLORS,
  type AnnotationColor,
  type DocumentId,
  type TagId,
} from '@shared/index.js';

import type { AnnotationsStore, StoreState } from '../data/annotations-store.js';

export class SpFilters extends HTMLElement {
  #store: AnnotationsStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #expanded = true;
  set store(next: AnnotationsStore | null) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next?.subscribe((state) => this.#render(state));
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render(this.#store?.state);
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }
  toggle(): void {
    this.#expanded = !this.#expanded;
    this.#render(this.#store?.state);
  }
  #render(state: StoreState | undefined): void {
    if (this.shadowRoot === null) return;
    const tags = this.#store?.getAllTags() ?? [];
    const tagCounts = this.#store?.getTagCounts() ?? new Map<TagId, number>();
    const colorCounts = this.#store?.getColorCounts() ?? new Map<AnnotationColor, number>();
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <section class="panel" aria-label="Filters">
        <button class="summary" type="button" aria-expanded="${this.#expanded}"><span>Filters</span><b>${this.#store?.getActiveFilterCount() ?? 0}</b></button>
        <div class="body" ${this.#expanded ? '' : 'hidden'}>
          <fieldset><legend>Tags</legend><div class="chips">${tags.map((tag) => tagChip(tag, tagCounts.get(tag) ?? 0, state?.filters.tags.has(tag) ?? false)).join('') || '<p>No tags yet</p>'}</div></fieldset>
          <fieldset><legend>Colors</legend><div class="colors">${ANNOTATION_COLORS.map((color) => colorChip(color, colorCounts.get(color) ?? 0, state?.filters.colors.has(color) ?? false)).join('')}</div></fieldset>
          <button class="favorites-only" type="button" aria-pressed="${state?.filters.favoritesOnly ?? false}"><span aria-hidden="true">★</span> Favorites only</button>
          <label>Document <ann-select name="document" value="${state?.filters.documentId ?? ''}"><option value="">All documents</option>${(state?.documents ?? []).map((doc) => `<option value="${doc.id}">${escapeHtml(doc.title)}</option>`).join('')}</ann-select></label>
          <div class="dates">
            <ann-input type="date" label="From" name="createdFrom" value="${state?.filters.createdFrom ?? ''}"></ann-input>
            <ann-input type="date" label="To" name="createdTo" value="${state?.filters.createdTo ?? ''}"></ann-input>
          </div>
          <ann-button class="reset" variant="secondary">Reset filters</ann-button>
        </div>
      </section>`;
    this.#wire();
  }
  #wire(): void {
    this.shadowRoot?.querySelector('.summary')?.addEventListener('click', () => this.toggle());
    this.shadowRoot?.querySelectorAll<HTMLElement>('[data-tag]').forEach((button) => {
      button.addEventListener('click', () =>
        this.#store?.actions.toggleTagFilter(button.dataset.tag as TagId),
      );
    });
    this.shadowRoot?.querySelectorAll<HTMLElement>('[data-color]').forEach((button) => {
      button.addEventListener('click', () =>
        this.#store?.actions.toggleColorFilter(button.dataset.color as AnnotationColor),
      );
    });
    this.shadowRoot?.querySelector('.favorites-only')?.addEventListener('click', () => {
      const current = this.#store?.state.filters.favoritesOnly ?? false;
      this.#store?.actions.setFavoritesOnly(!current);
    });
    this.shadowRoot
      ?.querySelector('ann-select[name="document"]')
      ?.addEventListener('annotaur:change', (event) => {
        const value = (event as CustomEvent<{ readonly value: string }>).detail.value;
        this.#store?.actions.setDocumentFilter(value.length === 0 ? null : (value as DocumentId));
      });
    const updateDates = (): void => {
      const from =
        this.shadowRoot?.querySelector('ann-input[name="createdFrom"]')?.getAttribute('value') ||
        undefined;
      const to =
        this.shadowRoot?.querySelector('ann-input[name="createdTo"]')?.getAttribute('value') ||
        undefined;
      // Decision: date filters are inclusive by local date string, matching browser date input semantics.
      this.#store?.actions.setDateRange(from, to);
    };
    this.shadowRoot
      ?.querySelectorAll('ann-input')
      .forEach((input) => input.addEventListener('annotaur:change', updateDates));
    this.shadowRoot
      ?.querySelector('.reset')
      ?.addEventListener('click', () => this.#store?.actions.clearFilters());
  }
}

const tagChip = (tag: TagId, count: number, selected: boolean): string =>
  `<ann-button variant="${selected ? 'primary' : 'secondary'}" data-tag="${tag}" aria-pressed="${selected}">${escapeHtml(tag)} (${count})</ann-button>`;
const colorChip = (color: AnnotationColor, count: number, selected: boolean): string =>
  `<button class="color" type="button" data-color="${color}" aria-pressed="${selected}" aria-label="${color} (${count})"><ann-color-chip color="${color}"></ann-color-chip><span>${selected ? '✓' : ''}</span><small>${count}</small></button>`;
const styles = (): string =>
  `:host{display:block;border-bottom:1px solid var(--ann-color-border);background:var(--ann-color-surface)}.panel{display:grid}.summary{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border:0;background:transparent;color:var(--ann-color-text);font:inherit;font-weight:750;cursor:pointer}.summary b{border-radius:999px;background:color-mix(in srgb,var(--ann-color-primary) 16%,transparent);padding:2px 8px}.body{display:grid;gap:12px;padding:0 12px 12px}fieldset{border:0;margin:0;padding:0;display:grid;gap:8px}legend{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--ann-color-text-muted);padding:0}.chips{display:flex;flex-wrap:wrap;gap:6px}.chips p{margin:0;color:var(--ann-color-text-muted);font-size:12px}.colors{display:flex;gap:8px;flex-wrap:wrap}.color{position:relative;border:1px solid var(--ann-color-border);border-radius:12px;background:var(--ann-color-bg);padding:6px;display:grid;gap:3px;place-items:center;cursor:pointer}.color[aria-pressed='true']{border-color:var(--ann-color-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--ann-color-primary) 18%,transparent)}.color span{position:absolute;top:2px;right:4px;font-weight:900}.color small{font-size:10px;color:var(--ann-color-text-muted)}.favorites-only{justify-self:start;border:1px solid var(--ann-color-border);border-radius:999px;background:var(--ann-color-bg);color:var(--ann-color-text);padding:7px 10px;font:inherit;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px}.favorites-only[aria-pressed='true']{border-color:color-mix(in srgb,var(--ann-color-warning) 65%,var(--ann-color-border));background:color-mix(in srgb,var(--ann-color-warning) 18%,var(--ann-color-bg));color:var(--ann-color-text)}label{display:grid;gap:5px;font-size:11px;color:var(--ann-color-text-muted)}.dates{display:grid;grid-template-columns:1fr 1fr;gap:8px}`;
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const defineSpFilters = (): void => {
  if (customElements.get('sp-filters') === undefined)
    customElements.define('sp-filters', SpFilters);
};
defineSpFilters();
