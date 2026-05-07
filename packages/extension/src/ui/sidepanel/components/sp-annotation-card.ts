// @requirement FR-002 FR-007 FR-008 FR-010 FR-012 A11Y-001 A11Y-006

import type { Annotation, AnnotationId, DocumentRef } from '@shared/index.js';

import { formatRelative, truncate } from './format.js';

export class SpAnnotationCard extends HTMLElement {
  #annotation: Annotation | null = null;
  #documentRef: DocumentRef | null = null;
  static observedAttributes = ['selected', 'focused'];
  get annotation(): Annotation | null {
    return this.#annotation;
  }
  set data(next: { readonly annotation: Annotation; readonly document: DocumentRef | null }) {
    this.#annotation = next.annotation;
    this.#documentRef = next.document;
    this.#render();
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  attributeChangedCallback(): void {
    this.#syncState();
  }
  #render(): void {
    if (this.shadowRoot === null || this.#annotation === null) return;
    const annotation = this.#annotation;
    const doc = this.#documentRef;
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <article class="card" role="option" aria-selected="${this.hasAttribute('selected')}" title="${escapeHtml(annotation.selectedText)}">
        <ann-checkbox class="select" aria-label="Select annotation"></ann-checkbox>
        <ann-color-chip color="${annotation.color}" aria-label="${annotation.color} highlight"></ann-color-chip>
        <section class="content">
          <p class="snippet">${escapeHtml(truncate(annotation.selectedText))}</p>
          <p class="note">${escapeHtml(truncate(annotation.note, 90))}</p>
          <footer>
            <span class="favicon" aria-hidden="true">${doc?.title.slice(0, 1).toUpperCase() ?? 'A'}</span>
            <span class="doc">${escapeHtml(doc?.title ?? 'Unknown document')}</span>
            <time datetime="${annotation.createdAt}">${formatRelative(annotation.createdAt)}</time>
          </footer>
          <div class="tags" aria-label="Tags">${annotation.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}</div>
        </section>
        <button class="menu" type="button" aria-label="Annotation actions">⋯</button>
      </article>`;
    this.shadowRoot.querySelector('.select')?.addEventListener('click', (event) => {
      event.stopPropagation();
      this.#emit('sp-card-select', { id: annotation.id });
    });
    this.shadowRoot.querySelector('.menu')?.addEventListener('click', (event) => {
      event.stopPropagation();
      this.#emit('sp-card-menu', { id: annotation.id, anchor: this });
    });
    this.#syncState();
  }
  #syncState(): void {
    const card = this.shadowRoot?.querySelector<HTMLElement>('.card');
    const checkbox = this.shadowRoot?.querySelector<HTMLElement>('ann-checkbox');
    if (card === null || card === undefined) return;
    const selected = this.hasAttribute('selected');
    card.setAttribute('aria-selected', String(selected));
    checkbox?.toggleAttribute('checked', selected);
    card.toggleAttribute('data-focused', this.hasAttribute('focused'));
  }
  #emit(type: string, detail: { readonly id: AnnotationId; readonly anchor?: HTMLElement }): void {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }
}

const styles = (): string =>
  `:host{display:block;height:100%;font-family:var(--ann-font-family)}.card{height:100%;box-sizing:border-box;display:grid;grid-template-columns:28px 28px minmax(0,1fr) 28px;gap:10px;align-items:start;padding:10px 12px;background:linear-gradient(135deg,color-mix(in srgb,var(--ann-color-surface) 94%,transparent),color-mix(in srgb,var(--ann-color-primary) 5%,var(--ann-color-surface)));border-bottom:1px solid color-mix(in srgb,var(--ann-color-border) 70%,transparent)}.card[data-focused]{box-shadow:inset 3px 0 0 var(--ann-color-primary)}.content{min-width:0;display:grid;gap:4px}.snippet{margin:0;font-weight:650;line-height:1.25;color:var(--ann-color-text)}.note{margin:0;color:var(--ann-color-text-muted);font-size:12px;min-height:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}footer{display:flex;gap:6px;align-items:center;color:var(--ann-color-text-muted);font-size:11px}.favicon{inline-size:16px;block-size:16px;border-radius:5px;display:grid;place-items:center;background:color-mix(in srgb,var(--ann-color-primary) 18%,transparent);font-size:10px;font-weight:700}.doc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}.tags{display:flex;gap:4px;overflow:hidden}.tags span{font-size:10px;padding:2px 6px;border-radius:999px;background:color-mix(in srgb,var(--ann-color-border) 45%,transparent);color:var(--ann-color-text-muted)}.menu{border:0;background:transparent;color:var(--ann-color-text-muted);border-radius:8px;cursor:pointer;font-size:20px;line-height:1}.menu:hover,.menu:focus-visible{background:color-mix(in srgb,var(--ann-color-primary) 12%,transparent);color:var(--ann-color-text);outline:0}`;
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const defineSpAnnotationCard = (): void => {
  if (customElements.get('sp-annotation-card') === undefined)
    customElements.define('sp-annotation-card', SpAnnotationCard);
};
defineSpAnnotationCard();
