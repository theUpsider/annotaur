// @requirement FR-010 FR-012 FR-013 FR-016 FR-017 A11Y-001 A11Y-002 A11Y-006 NFR-002

import type { Annotation, AnnotationId, DocumentRef } from '@shared/index.js';
import type { AnnListItem } from '@/ui/shell/components/ann-list.js';
import type { AnnList } from '@/ui/shell/components/ann-list.js';

import type { AnnotationsStore } from '../data/annotations-store.js';
import './sp-annotation-card.js';
import type { SpAnnotationCard } from './sp-annotation-card.js';

type Row =
  | { readonly kind: 'header'; readonly id: string; readonly label: string; readonly count: number }
  | {
      readonly kind: 'annotation';
      readonly id: AnnotationId;
      readonly annotation: Annotation;
      readonly document: DocumentRef | null;
    };

interface RowListItem extends AnnListItem {
  readonly data: Row;
}

export class SpAnnotationList extends HTMLElement {
  #store: AnnotationsStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #rows: readonly Row[] = [];
  #activeIndex = 0;
  set store(next: AnnotationsStore | null) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next?.subscribe(() => this.#render());
    this.#render();
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }
  focusSearchResult(): void {
    this.#focusRow(this.#rows.findIndex((row) => row.kind === 'annotation'));
  }
  #render(): void {
    if (this.shadowRoot === null || this.#store === null) return;
    const state = this.#store.state;
    const visible = this.#store.getFilteredSorted();
    if (state.annotations.length === 0 || visible.length === 0) {
      this.#rows = [];
      this.shadowRoot.innerHTML = `<style>${styles()}</style><section class="empty-wrap">${state.annotations.length === 0 ? emptyAll() : emptyFiltered()}</section>`;
      this.shadowRoot
        .querySelector('ann-button')
        ?.addEventListener('click', () => this.#store?.actions.clearFilters());
      return;
    }
    this.#rows = this.#flattenRows();
    this.#activeIndex = Math.min(this.#activeIndex, Math.max(0, this.#rows.length - 1));
    this.shadowRoot.innerHTML = `<style>${styles()}</style><ann-list row-height="96" aria-label="Annotations"></ann-list><ann-dialog id="actions"></ann-dialog>`;
    const list = this.shadowRoot.querySelector<AnnList>('ann-list');
    if (list !== null) {
      // Decision: grouped mode uses mixed rows in the virtual sequence; headers are compact visual rows inside the same fixed-height list for predictable p95 list math.
      list.items = this.#rows.map((row) => ({
        id: row.id,
        label: row.kind === 'header' ? row.label : row.annotation.selectedText,
        data: row,
      })) satisfies RowListItem[];
      list.renderRow = (item: AnnListItem, index: number) =>
        this.#renderRow((item as RowListItem).data, index);
      list.addEventListener('annotaur:list-activate', (event) => this.#activateFromEvent(event));
      list.addEventListener('keydown', (event) => {
        if (event instanceof KeyboardEvent) this.#handleKey(event);
      });
    }
  }
  #flattenRows(): readonly Row[] {
    if (this.#store === null) return [];
    const rows: Row[] = [];
    for (const group of this.#store.getGrouped()) {
      if (this.#store.state.grouping === 'document') {
        const label = group.document?.title ?? 'Unknown document';
        rows.push({
          kind: 'header',
          id: `header:${group.document?.id ?? label}`,
          label,
          count: group.annotations.length,
        });
      }
      for (const annotation of group.annotations)
        rows.push({ kind: 'annotation', id: annotation.id, annotation, document: group.document });
    }
    return rows;
  }
  #renderRow(row: Row, index: number): HTMLElement {
    if (row.kind === 'header') {
      const header = document.createElement('div');
      header.className = 'group-header';
      header.setAttribute('role', 'separator');
      header.setAttribute('aria-label', `${row.label} (${row.count})`);
      header.innerHTML = `<span>${escapeHtml(row.label)}</span><b>${row.count}</b>`;
      return header;
    }
    const card = document.createElement('sp-annotation-card') as SpAnnotationCard;
    card.data = { annotation: row.annotation, document: row.document };
    card.toggleAttribute('selected', this.#store?.state.selection.has(row.annotation.id) ?? false);
    card.toggleAttribute('focused', index === this.#activeIndex);
    card.tabIndex = index === this.#activeIndex ? 0 : -1;
    card.addEventListener('click', (event) =>
      this.#handleRowClick(event, row.annotation.id, index),
    );
    card.addEventListener('contextmenu', (event) => this.#openActions(event, row.annotation.id));
    card.addEventListener('sp-card-select', () => this.#store?.actions.select(row.annotation.id));
    card.addEventListener('sp-card-menu', (event) => this.#openActions(event, row.annotation.id));
    const favorite = document.createElement('button');
    // Decision: favorites use a star because it is compact, familiar in dense annotation lists, and remains legible at 16px.
    favorite.className = 'favorite';
    favorite.type = 'button';
    favorite.dataset.id = row.annotation.id;
    favorite.setAttribute('aria-pressed', String(row.annotation.favorite));
    favorite.setAttribute(
      'aria-label',
      row.annotation.favorite ? 'Remove annotation from favorites' : 'Mark annotation as favorite',
    );
    favorite.textContent = row.annotation.favorite ? '★' : '☆';
    favorite.addEventListener('click', (event) => {
      event.stopPropagation();
      void this.#store?.actions.setFavorite(row.annotation.id, !row.annotation.favorite);
    });
    card.append(favorite);
    return card;
  }
  #handleRowClick(event: Event, id: AnnotationId, index: number): void {
    if (event instanceof MouseEvent && event.shiftKey) {
      this.#store?.actions.selectRange(id);
      this.#focusRow(index);
      return;
    }
    this.#focusRow(index);
    void this.#store?.actions.activate(id);
  }
  #activateFromEvent(event: Event): void {
    const detail = (event as CustomEvent<{ readonly index: number }>).detail;
    const row = this.#rows[detail.index];
    this.#focusRow(detail.index);
    if (row?.kind === 'annotation') void this.#store?.actions.activate(row.id);
  }
  #handleKey(event: KeyboardEvent): void {
    const annotation = this.#nearestAnnotation(this.#activeIndex);
    if (event.key === 'ArrowDown') this.#focusRow(this.#activeIndex + (event.shiftKey ? 1 : 0));
    if (event.key === 'ArrowUp') this.#focusRow(this.#activeIndex - (event.shiftKey ? 1 : 0));
    if (annotation === null) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      this.#store?.actions.selectAll(this.#store.getVisibleIds());
    } else if (event.key === ' ') {
      event.preventDefault();
      if (event.shiftKey) this.#store?.actions.selectRange(annotation.id);
      else this.#store?.actions.select(annotation.id);
    } else if (event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      this.#store?.actions.selectRange(annotation.id);
    } else if (event.key === 'Delete') {
      event.preventDefault();
      if (confirm(`Delete ${this.#store?.state.selection.size || 1} annotation(s)?`))
        void this.#store?.actions.deleteSelected();
    } else if (event.key === 'Escape') {
      this.#store?.actions.clearSelection();
    } else if (event.key === 'ContextMenu') {
      this.#openActions(event, annotation.id);
    }
  }
  #nearestAnnotation(index: number): Extract<Row, { readonly kind: 'annotation' }> | null {
    for (let i = Math.max(0, index); i < this.#rows.length; i++)
      if (this.#rows[i]?.kind === 'annotation')
        return this.#rows[i] as Extract<Row, { readonly kind: 'annotation' }>;
    return null;
  }
  #focusRow(index: number): void {
    this.#activeIndex = Math.min(Math.max(0, index), Math.max(0, this.#rows.length - 1));
    this.#render();
    this.shadowRoot?.querySelector<HTMLElement>(`[data-index="${this.#activeIndex}"]`)?.focus();
  }
  #openActions(event: Event, id: AnnotationId): void {
    event.preventDefault();
    const dialog = this.shadowRoot?.querySelector<HTMLElement>('#actions');
    if (dialog === null || dialog === undefined) return;
    dialog.innerHTML = `<h2>Annotation actions</h2><menu><ann-button data-action="edit">Edit</ann-button><ann-button data-action="color">Change color</ann-button><ann-button data-action="tags">Manage tags</ann-button><ann-button data-action="copy">Copy</ann-button><ann-button data-action="delete" variant="danger">Delete</ann-button></menu>`;
    dialog
      .querySelector('[data-action="copy"]')
      ?.addEventListener(
        'click',
        () =>
          void navigator.clipboard?.writeText(
            this.#nearestAnnotation(this.#activeIndex)?.annotation.selectedText ?? '',
          ),
      );
    dialog.querySelector('[data-action="delete"]')?.addEventListener('click', () => {
      this.#store?.actions.select(id);
      if (confirm('Delete this annotation?')) void this.#store?.actions.deleteSelected();
    });
    dialog.setAttribute('open', '');
  }
}

const emptyAll = (): string =>
  `<h2>No annotations yet</h2><ann-empty-state heading="No annotations yet" description="Open any page to start annotating. Your highlights and notes will appear here." action-label="Open any page to start annotating"></ann-empty-state>`;
const emptyFiltered = (): string =>
  `<h2>No annotations match these filters</h2><ann-empty-state heading="No annotations match these filters" description="Reset filters or try a broader search." action-label="Reset filters"><ann-button>Reset filters</ann-button></ann-empty-state>`;
const styles = (): string =>
  `:host{display:block;min-height:0}.empty-wrap{padding:28px 16px}ann-list{display:block;height:100%}.group-header{box-sizing:border-box;height:100%;display:flex;align-items:center;justify-content:space-between;padding:0 12px;border-bottom:1px solid var(--ann-color-border);background:color-mix(in srgb,var(--ann-color-primary) 11%,var(--ann-color-surface));color:var(--ann-color-text-muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}.group-header b{font-size:11px;border-radius:999px;padding:2px 7px;background:var(--ann-color-surface)}.favorite{position:absolute;top:8px;right:42px;z-index:2;border:1px solid var(--ann-color-border);border-radius:999px;background:color-mix(in srgb,var(--ann-color-surface) 92%,transparent);color:var(--ann-color-warning);inline-size:30px;block-size:30px;display:grid;place-items:center;cursor:pointer;font-size:17px;line-height:1}.favorite[aria-pressed='true']{background:color-mix(in srgb,var(--ann-color-warning) 20%,var(--ann-color-surface));border-color:color-mix(in srgb,var(--ann-color-warning) 60%,var(--ann-color-border))}.favorite:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}menu{display:grid;gap:8px;padding:0;margin:12px 0 0}`;
const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const defineSpAnnotationList = (): void => {
  if (customElements.get('sp-annotation-list') === undefined)
    customElements.define('sp-annotation-list', SpAnnotationList);
};
defineSpAnnotationList();
