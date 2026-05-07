// @requirement FR-013 FR-014 A11Y-001 A11Y-006

import type { AnnotationColor } from '@shared/index.js';

import type { AnnotationsStore, StoreState } from '../data/annotations-store.js';
import './sp-color-picker.js';
import './sp-tag-editor-dialog.js';
import type { SpTagEditorDialog } from './sp-tag-editor-dialog.js';
import type { SpColorPicker } from './sp-color-picker.js';

export class SpBulkActionsBar extends HTMLElement {
  #store: AnnotationsStore | null = null;
  #unsubscribe: (() => void) | undefined;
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
  #render(state: StoreState | undefined): void {
    if (this.shadowRoot === null) return;
    const count = state?.selection.size ?? 0;
    if (count === 0) {
      this.shadowRoot.innerHTML = '';
      return;
    }
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <aside role="region" aria-label="Bulk annotation actions">
        <strong>${count} selected</strong>
        <ann-button class="color" variant="secondary">Change color</ann-button>
        <ann-button class="tags" variant="secondary">Manage tags</ann-button>
        <ann-button class="favorite" variant="secondary">Mark favorite</ann-button>
        <ann-button class="unfavorite" variant="secondary">Unmark favorite</ann-button>
        <ann-button class="json" variant="secondary">Export JSON</ann-button>
        <ann-button class="markdown" variant="secondary">Export Markdown</ann-button>
        <ann-button class="delete" variant="danger">Delete</ann-button>
        <ann-button class="clear" variant="ghost">Clear</ann-button>
      </aside><ann-dialog id="dialog"></ann-dialog><sp-tag-editor-dialog></sp-tag-editor-dialog>`;
    const tagDialog = this.shadowRoot.querySelector<SpTagEditorDialog>('sp-tag-editor-dialog');
    if (tagDialog !== null) tagDialog.store = this.#store;
    this.#wire();
  }
  #wire(): void {
    this.shadowRoot
      ?.querySelector('.clear')
      ?.addEventListener('click', () => this.#store?.actions.clearSelection());
    this.shadowRoot?.querySelector('.delete')?.addEventListener('click', () => {
      if (confirm(`Delete ${this.#store?.state.selection.size ?? 0} selected annotations?`))
        void this.#store?.actions.deleteSelected();
    });
    this.shadowRoot
      ?.querySelector('.json')
      ?.addEventListener('click', () => void this.#export('json'));
    this.shadowRoot
      ?.querySelector('.markdown')
      ?.addEventListener('click', () => void this.#export('markdown'));
    this.shadowRoot?.querySelector('.color')?.addEventListener('click', () => this.#openColor());
    this.shadowRoot?.querySelector('.tags')?.addEventListener('click', () => void this.#openTags());
    this.shadowRoot
      ?.querySelector('.favorite')
      ?.addEventListener('click', () => void this.#store?.actions.setFavoriteForSelected(true));
    this.shadowRoot
      ?.querySelector('.unfavorite')
      ?.addEventListener('click', () => void this.#store?.actions.setFavoriteForSelected(false));
  }
  async #export(format: 'json' | 'markdown'): Promise<void> {
    const blob = await this.#store?.actions.exportSelected(format);
    this.dispatchEvent(
      new CustomEvent('sp-export-ready', {
        bubbles: true,
        composed: true,
        detail: { blob, format },
      }),
    );
  }
  #openColor(): void {
    const dialog = this.shadowRoot?.querySelector<HTMLElement>('#dialog');
    if (dialog === null || dialog === undefined) return;
    dialog.innerHTML = `<h2>Change selected color</h2><sp-color-picker></sp-color-picker>`;
    dialog
      .querySelector<SpColorPicker>('sp-color-picker')
      ?.addEventListener('sp-color-change', (event) => {
        const color = (event as CustomEvent<{ readonly color: AnnotationColor }>).detail.color;
        void this.#store?.actions.setColorForSelected(color);
        dialog.removeAttribute('open');
      });
    dialog.setAttribute('open', '');
  }
  async #openTags(): Promise<void> {
    const dialog = this.shadowRoot?.querySelector<SpTagEditorDialog>('sp-tag-editor-dialog');
    if (dialog === null || dialog === undefined) return;
    const tags = await dialog.open([]);
    if (tags.length > 0) await this.#store?.actions.setTagsForSelected(tags);
  }
}

// Decision: bulk actions are sticky at the bottom, near thumbs in narrow side panels and away from the persistent search controls.
const styles = (): string =>
  `:host{display:block;position:sticky;bottom:0;z-index:5}aside{display:flex;align-items:center;gap:7px;overflow:auto;padding:10px 12px;border-top:1px solid var(--ann-color-border);background:linear-gradient(180deg,color-mix(in srgb,var(--ann-color-surface) 92%,transparent),var(--ann-color-bg));box-shadow:0 -10px 30px color-mix(in srgb,#000 14%,transparent)}strong{white-space:nowrap;font-size:12px;margin-right:4px}h2{margin:0 0 12px;font-size:18px}`;
export const defineSpBulkActionsBar = (): void => {
  if (customElements.get('sp-bulk-actions-bar') === undefined)
    customElements.define('sp-bulk-actions-bar', SpBulkActionsBar);
};
defineSpBulkActionsBar();
