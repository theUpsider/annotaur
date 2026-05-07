// @requirement FR-105 A11Y-020 A11Y-021

import type { Annotation, ConflictView } from '@shared/index.js';

import type { ConflictsStore } from '../stores/conflicts-store.js';

export class SpConflictMergeEditor extends HTMLElement {
  #store: ConflictsStore | null = null;
  #conflict: ConflictView | null = null;

  set store(next: ConflictsStore | null) {
    this.#store = next;
  }

  set conflict(next: ConflictView | null) {
    this.#conflict = next;
    this.#render();
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }

  #render(): void {
    if (this.shadowRoot === null) return;
    if (this.#conflict === null) {
      this.shadowRoot.innerHTML = '';
      return;
    }
    const local = annotationLike(this.#conflict.localSnapshot);
    const remote = annotationLike(this.#conflict.remoteSnapshot);
    const seed = local ?? remote;
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <section class="merge" aria-label="Manual merge editor">
        <header>
          <button class="back" type="button">← Back</button>
          <div><p>Manual merge</p><h3>${escapeHtml(this.#conflict.resourceId)}</h3></div>
        </header>
        <div class="compare" aria-label="Local and remote versions">
          ${panel('Local version', local)}
          ${panel('Remote version', remote)}
        </div>
        <form>
          <label>Kind <select name="kind"><option value="highlight" ${seed?.kind === 'highlight' ? 'selected' : ''}>Highlight</option><option value="note" ${seed?.kind === 'note' ? 'selected' : ''}>Note</option></select></label>
          <label>Color <select name="color">${['yellow', 'red', 'green', 'blue', 'orange', 'purple']
            .map(
              (color) =>
                `<option value="${color}" ${seed?.color === color ? 'selected' : ''}>${color}</option>`,
            )
            .join('')}</select></label>
          <label class="wide">Selected text <textarea name="selectedText">${escapeHtml(seed?.selectedText ?? '')}</textarea></label>
          <label class="wide">Note <textarea name="note">${escapeHtml(seed?.note ?? '')}</textarea></label>
          <label class="wide">Tags <input name="tags" value="${escapeHtml(seed?.tags.join(', ') ?? '')}"></label>
          <menu><button class="cancel" type="button">Cancel</button><button class="save" type="submit">Save merged version</button></menu>
        </form>
        <span class="live" aria-live="polite"></span>
      </section>`;
    this.#wire();
  }

  #wire(): void {
    const root = this.shadowRoot;
    root?.querySelector('.back')?.addEventListener('click', () => this.#cancel());
    root?.querySelector('.cancel')?.addEventListener('click', () => this.#cancel());
    root?.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#save();
    });
  }

  #cancel(): void {
    this.dispatchEvent(
      new CustomEvent('sp-conflict-merge-cancel', { bubbles: true, composed: true }),
    );
  }

  async #save(): Promise<void> {
    if (this.#conflict === null) return;
    const form = this.shadowRoot?.querySelector('form');
    if (form === null || form === undefined) return;
    const data = new FormData(form);
    const payload = {
      kind: stringValue(data, 'kind'),
      color: stringValue(data, 'color'),
      selectedText: stringValue(data, 'selectedText'),
      note: stringValue(data, 'note'),
      tags: stringValue(data, 'tags')
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
    };
    const outcome = await this.#store?.actions.resolve(this.#conflict.resourceId, 'merge', payload);
    const live = this.shadowRoot?.querySelector('.live');
    if (live !== null && live !== undefined) {
      live.textContent = outcome?.ok === true ? 'Resolved: merge' : 'Merge failed';
    }
    if (outcome?.ok === true) this.#cancel();
  }
}

const panel = (title: string, annotation: Annotation | null): string => `<article>
  <h4>${title}</h4>
  <dl>
    <dt>Text</dt><dd>${escapeHtml(annotation?.selectedText ?? 'Missing')}</dd>
    <dt>Note</dt><dd>${escapeHtml(annotation?.note ?? '')}</dd>
    <dt>Color</dt><dd>${escapeHtml(annotation?.color ?? '')}</dd>
    <dt>Tags</dt><dd>${escapeHtml(annotation?.tags.join(', ') ?? '')}</dd>
  </dl>
</article>`;

const annotationLike = (value: unknown): Annotation | null => {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Partial<Annotation>;
  return typeof record.id === 'string' && typeof record.selectedText === 'string'
    ? (record as Annotation)
    : null;
};

const stringValue = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === 'string' ? value : '';
};

const styles = (): string =>
  `:host{
    display:block;
  }
  .merge{
    display:grid;
    gap:14px;
  }
  header{
    display:flex;
    gap:12px;
    align-items:center;
  }
  header p{
    margin:0;
    color:var(--ann-color-text-muted);
    font-size:11px;
    text-transform:uppercase;
    letter-spacing:.08em;
  }
  h3{
    margin:0;
    font-size:18px;
  }
  .back,.cancel{
    border:1px solid var(--ann-color-border);
    border-radius:999px;
    background:var(--ann-color-surface);
    color:var(--ann-color-text);
    padding:6px 10px;
    cursor:pointer;
  }
  .compare{
    display:grid;
    grid-template-columns:1fr 1fr;
    gap:10px;
  }
  article{
    border:1px solid var(--ann-color-border);
    border-radius:14px;
    padding:12px;
    background:
      linear-gradient(160deg,
        color-mix(in srgb,var(--ann-color-surface) 92%,var(--ann-color-primary)),
        var(--ann-color-surface));
  }
  h4{
    margin:0 0 8px;
  }
  dl{
    display:grid;
    gap:5px;
    margin:0;
  }
  dt{
    font-size:10px;
    text-transform:uppercase;
    color:var(--ann-color-text-muted);
  }
  dd{
    margin:0;
    overflow-wrap:anywhere;
  }
  form{
    display:grid;
    grid-template-columns:1fr 1fr;
    gap:10px;
  }
  label{
    display:grid;
    gap:5px;
    font-size:11px;
    color:var(--ann-color-text-muted);
  }
  .wide{
    grid-column:1/-1;
  }
  input,select,textarea{
    box-sizing:border-box;
    width:100%;
    border:1px solid var(--ann-color-border);
    border-radius:10px;
    background:var(--ann-color-bg);
    color:var(--ann-color-text);
    padding:8px;
    font:inherit;
  }
  textarea{
    min-height:74px;
    resize:vertical;
  }
  menu{
    grid-column:1/-1;
    display:flex;
    justify-content:flex-end;
    gap:8px;
    margin:0;
    padding:0;
  }
  .save{
    border:0;
    border-radius:999px;
    background:var(--ann-color-primary);
    color:#fff;
    font-weight:800;
    padding:8px 14px;
    cursor:pointer;
  }
  button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{
    outline:2px solid var(--ann-color-focus);
    outline-offset:2px;
  }
  .live{
    position:absolute;
    width:1px;
    height:1px;
    overflow:hidden;
    clip-path:inset(50%);
  }
  @media (max-width:720px){
    .compare,form{
      grid-template-columns:1fr;
    }
    .wide{
      grid-column:auto;
    }
  }`;

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const defineSpConflictMergeEditor = (): void => {
  if (customElements.get('sp-conflict-merge-editor') === undefined)
    customElements.define('sp-conflict-merge-editor', SpConflictMergeEditor);
};
defineSpConflictMergeEditor();
