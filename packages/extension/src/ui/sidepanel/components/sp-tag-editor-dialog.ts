// @requirement FR-011 FR-013 A11Y-001 A11Y-006

import type { TagId } from '@shared/index.js';
import type { AnnotationsStore } from '../data/annotations-store.js';

export class SpTagEditorDialog extends HTMLElement {
  #store: AnnotationsStore | null = null;
  #selected = new Set<TagId>();
  #resolver: ((tags: readonly TagId[]) => void) | null = null;
  set store(next: AnnotationsStore | null) {
    this.#store = next;
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render(false);
  }
  open(initialTags: readonly TagId[]): Promise<readonly TagId[]> {
    this.#selected = new Set(initialTags);
    this.#render(true);
    return new Promise((resolve) => {
      this.#resolver = resolve;
      queueMicrotask(() => this.shadowRoot?.querySelector<HTMLInputElement>('input')?.focus());
    });
  }
  #render(open: boolean): void {
    if (this.shadowRoot === null) return;
    const allTags = this.#store?.getAllTags() ?? [];
    this.shadowRoot.innerHTML = `<style>${styles()}</style><ann-dialog ${open ? 'open' : ''} aria-label="Manage tags"><form><h2>Manage tags</h2><div class="selected">${[...this.#selected].map((tag) => chip(tag, true)).join('')}</div><label>Add tag<input autocomplete="off" list="tag-options" /></label><datalist id="tag-options">${allTags.map((tag) => `<option value="${escapeHtml(tag)}"></option>`).join('')}</datalist><div class="suggestions">${allTags
      .filter((tag) => !this.#selected.has(tag))
      .map((tag) => chip(tag, false))
      .join(
        '',
      )}</div><footer><ann-button class="cancel" variant="ghost">Cancel</ann-button><ann-button class="save">Save</ann-button></footer></form></ann-dialog>`;
    this.#wire();
  }
  #wire(): void {
    const dialog = this.shadowRoot?.querySelector('ann-dialog');
    const input = this.shadowRoot?.querySelector<HTMLInputElement>('input');
    input?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.#add(input.value as TagId);
        input.value = '';
      } else if (event.key === 'Backspace' && input.value.length === 0) {
        const last = [...this.#selected].at(-1);
        if (last !== undefined) this.#selected.delete(last);
        this.#render(true);
      } else if (event.key === 'Escape') {
        this.#close([]);
      }
    });
    this.shadowRoot?.querySelectorAll<HTMLElement>('[data-tag]').forEach((button) => {
      button.addEventListener('click', () => {
        const tag = button.dataset.tag as TagId;
        if (this.#selected.has(tag)) this.#selected.delete(tag);
        else this.#selected.add(tag);
        this.#render(true);
      });
    });
    this.shadowRoot?.querySelector('.save')?.addEventListener('click', (event) => {
      event.preventDefault();
      this.#close([...this.#selected]);
    });
    this.shadowRoot?.querySelector('.cancel')?.addEventListener('click', (event) => {
      event.preventDefault();
      this.#close([]);
    });
    dialog?.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key === 'Escape') this.#close([]);
    });
  }
  #add(raw: TagId): void {
    const trimmed = raw.trim() as TagId;
    if (trimmed.length === 0) return;
    this.#selected.add(trimmed);
    this.#render(true);
  }
  #close(tags: readonly TagId[]): void {
    this.shadowRoot?.querySelector('ann-dialog')?.removeAttribute('open');
    this.#resolver?.(tags);
    this.#resolver = null;
    this.dispatchEvent(
      new CustomEvent('sp-tags-save', { bubbles: true, composed: true, detail: { tags } }),
    );
  }
}
const chip = (tag: TagId, selected: boolean): string =>
  `<button type="button" data-tag="${escapeHtml(tag)}" aria-pressed="${selected}">${escapeHtml(tag)}${selected ? ' ×' : ''}</button>`;
const styles = (): string =>
  `form{display:grid;gap:14px;min-width:260px}h2{margin:0;font-size:18px}.selected,.suggestions{display:flex;flex-wrap:wrap;gap:6px;min-height:28px}button[data-tag]{border:1px solid var(--ann-color-border);border-radius:999px;background:var(--ann-color-surface);padding:5px 9px;color:var(--ann-color-text);cursor:pointer}button[aria-pressed='true']{background:color-mix(in srgb,var(--ann-color-primary) 16%,var(--ann-color-surface));border-color:var(--ann-color-primary)}label{display:grid;gap:5px;color:var(--ann-color-text-muted);font-size:12px}input{height:36px;border:1px solid var(--ann-color-border);border-radius:10px;background:var(--ann-color-surface);color:var(--ann-color-text);padding:0 10px}footer{display:flex;justify-content:end;gap:8px}`;
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const defineSpTagEditorDialog = (): void => {
  if (customElements.get('sp-tag-editor-dialog') === undefined)
    customElements.define('sp-tag-editor-dialog', SpTagEditorDialog);
};
defineSpTagEditorDialog();
