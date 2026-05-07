// @requirement FR-102 FR-103 FR-104 FR-105 FR-106 A11Y-020 A11Y-021

import type { Annotation, ConflictResolution, ConflictView } from '@shared/index.js';

import type { ConflictsState, ConflictsStore } from '../stores/conflicts-store.js';
import './sp-conflict-merge-editor.js';
import type { SpConflictMergeEditor } from './sp-conflict-merge-editor.js';

export class SpConflictReview extends HTMLElement {
  #store: ConflictsStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #open = false;
  #mergeId: string | null = null;

  set store(next: ConflictsStore | null) {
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

  async open(): Promise<void> {
    this.#open = true;
    await this.#store?.actions.refresh();
    this.#render(this.#store?.state);
    queueMicrotask(() => this.shadowRoot?.querySelector<HTMLElement>('.row input')?.focus());
  }

  close(): void {
    this.#open = false;
    this.#mergeId = null;
    this.#render(this.#store?.state);
  }

  #render(state: ConflictsState | undefined): void {
    if (this.shadowRoot === null) return;
    if (!this.#open) {
      this.shadowRoot.innerHTML = `<style>${styles()}</style>`;
      return;
    }
    const conflicts = state?.conflicts ?? [];
    const selected = state?.selected ?? new Set<string>();
    const mergeConflict =
      conflicts.find((conflict) => conflict.resourceId === this.#mergeId) ?? null;
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <div class="backdrop">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="conflict-title" tabindex="-1">
          <header>
            <div><p>Sync attention needed</p><h2 id="conflict-title">Review ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}</h2></div>
            <button class="close" type="button" aria-label="Close conflict review">×</button>
          </header>
          <div class="live" aria-live="polite">${escapeHtml(state?.announcement ?? `${conflicts.length} conflicts ready for review`)}</div>
          ${mergeConflict === null ? this.#listTemplate(conflicts, selected, state) : '<sp-conflict-merge-editor></sp-conflict-merge-editor>'}
        </section>
      </div>`;
    const editor = this.shadowRoot.querySelector<SpConflictMergeEditor>('sp-conflict-merge-editor');
    if (editor !== null) {
      editor.store = this.#store;
      editor.conflict = mergeConflict;
      editor.addEventListener('sp-conflict-merge-cancel', () => {
        this.#mergeId = null;
        this.#render(this.#store?.state);
      });
    }
    this.#wire();
  }

  #listTemplate(
    conflicts: readonly ConflictView[],
    selected: ReadonlySet<string>,
    state: ConflictsState | undefined,
  ): string {
    if (conflicts.length === 0)
      return `<main class="empty"><h3>No conflicts remain</h3><p>Everything is reconciled.</p></main>`;
    const allSelected = conflicts.length > 0 && selected.size === conflicts.length;
    return `<nav class="batch" aria-label="Batch conflict actions">
        <label><input class="select-all" type="checkbox" ${allSelected ? 'checked' : ''}> Select all</label>
        <button class="batch-local" type="button" ${selected.size === 0 ? 'disabled' : ''}>Keep local for selected</button>
        <button class="batch-remote" type="button" ${selected.size === 0 ? 'disabled' : ''}>Keep remote for selected</button>
        ${state?.isLoading === true ? '<span>Loading…</span>' : ''}
      </nav>
      <main class="list" aria-label="Conflict list">
        ${conflicts.map((conflict, index) => this.#row(conflict, selected.has(conflict.resourceId), index)).join('')}
      </main>`;
  }

  #row(conflict: ConflictView, selected: boolean, index: number): string {
    const local = annotationLike(conflict.localSnapshot);
    const remote = annotationLike(conflict.remoteSnapshot);
    const fields = diffFields(local, remote);
    return `<article class="row" data-id="${escapeHtml(conflict.resourceId)}" tabindex="-1" aria-label="Conflict ${index + 1}: ${escapeHtml(conflict.resourceKind)} ${escapeHtml(conflict.resourceId)}">
      <div class="row-head">
        <label><input type="checkbox" data-select="${escapeHtml(conflict.resourceId)}" ${selected ? 'checked' : ''}> <strong>${escapeHtml(conflict.resourceKind)}</strong> <code>${escapeHtml(conflict.resourceId)}</code></label>
        <span>Local ${formatTime(conflict.localUpdatedAt)} · Remote ${formatTime(conflict.remoteUpdatedAt)}</span>
      </div>
      <div class="diff" role="table" aria-label="Local and remote differences">
        <div role="row" class="diff-head"><b role="columnheader">Field</b><b role="columnheader">Local</b><b role="columnheader">Remote</b></div>
        ${fields
          .map(
            (field) =>
              `<div role="row" data-diff="${field.changed ? 'changed' : 'same'}"><span role="cell">${escapeHtml(field.name)}</span><span role="cell">${escapeHtml(field.local)}</span><span role="cell">${escapeHtml(field.remote)}</span></div>`,
          )
          .join('')}
      </div>
      <menu>
        <button data-action="keep-local" data-id="${escapeHtml(conflict.resourceId)}" type="button">Keep Local</button>
        <button data-action="keep-remote" data-id="${escapeHtml(conflict.resourceId)}" type="button">Keep Remote</button>
        <button data-action="merge" data-id="${escapeHtml(conflict.resourceId)}" type="button">Merge…</button>
      </menu>
    </article>`;
  }

  #wire(): void {
    const root = this.shadowRoot;
    root?.querySelector('.close')?.addEventListener('click', () => this.close());
    root?.querySelector('.dialog')?.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key === 'Escape') this.close();
    });
    root
      ?.querySelector('.select-all')
      ?.addEventListener('change', () => this.#store?.actions.selectAll());
    root
      ?.querySelector('.batch-local')
      ?.addEventListener('click', () => void this.#store?.actions.resolveSelected('keep-local'));
    root
      ?.querySelector('.batch-remote')
      ?.addEventListener('click', () => void this.#store?.actions.resolveSelected('keep-remote'));
    root?.querySelectorAll<HTMLInputElement>('[data-select]').forEach((input) => {
      input.addEventListener('change', () =>
        this.#store?.actions.toggle(input.dataset.select ?? ''),
      );
    });
    root?.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => {
      button.addEventListener('click', () => void this.#action(button));
    });
  }

  async #action(button: HTMLButtonElement): Promise<void> {
    const id = button.dataset.id ?? '';
    const action = button.dataset.action as ConflictResolution | undefined;
    if (action === 'merge') {
      this.#mergeId = id;
      this.#render(this.#store?.state);
      return;
    }
    if (action === 'keep-local' || action === 'keep-remote')
      await this.#store?.actions.resolve(id, action);
  }
}

type Field = {
  readonly name: string;
  readonly local: string;
  readonly remote: string;
  readonly changed: boolean;
};

const diffFields = (local: Annotation | null, remote: Annotation | null): readonly Field[] =>
  ['selectedText', 'note', 'color', 'kind', 'tags'].map((name) => {
    const left = valueFor(local, name);
    const right = valueFor(remote, name);
    return { name, local: left, remote: right, changed: left !== right };
  });

const valueFor = (annotation: Annotation | null, key: string): string => {
  if (annotation === null) return 'Missing';
  if (key === 'tags') return annotation.tags.join(', ');
  const value = annotation[key as keyof Annotation];
  return typeof value === 'string' ? value : JSON.stringify(value);
};

const annotationLike = (value: unknown): Annotation | null => {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Partial<Annotation>;
  return typeof record.id === 'string' && typeof record.selectedText === 'string'
    ? (record as Annotation)
    : null;
};

const formatTime = (value: number): string =>
  Number.isFinite(value) && value > 10_000_000_000
    ? new Date(value).toLocaleString()
    : String(value);

const styles = (): string =>
  `:host{
    position:fixed;
    inset:0;
    z-index:2147483647;
  }
  .backdrop{
    position:fixed;
    inset:0;
    background:color-mix(in srgb,#000 42%,transparent);
    display:grid;
    place-items:center;
    padding:18px;
  }
  .dialog{
    inline-size:min(980px,calc(100vw - 24px));
    max-block-size:calc(100vh - 24px);
    overflow:auto;
    border:1px solid var(--ann-color-border);
    border-radius:22px;
    background:
      radial-gradient(circle at 0 0,
        color-mix(in srgb,var(--ann-color-danger) 12%,transparent),
        transparent 32%),
      var(--ann-color-surface);
    box-shadow:0 25px 80px color-mix(in srgb,#000 30%,transparent);
    color:var(--ann-color-text);
  }
  header{
    position:sticky;
    top:0;
    z-index:1;
    display:flex;
    justify-content:space-between;
    gap:12px;
    align-items:start;
    padding:18px;
    border-bottom:1px solid var(--ann-color-border);
    background:color-mix(in srgb,var(--ann-color-surface) 94%,transparent);
    backdrop-filter:blur(10px);
  }
  header p{
    margin:0 0 3px;
    color:var(--ann-color-danger);
    font-size:11px;
    font-weight:900;
    text-transform:uppercase;
    letter-spacing:.1em;
  }
  h2{
    margin:0;
  }
  .close{
    border:0;
    border-radius:50%;
    inline-size:34px;
    block-size:34px;
    font-size:22px;
    background:var(--ann-color-bg);
    color:var(--ann-color-text);
    cursor:pointer;
  }
  .batch{
    position:sticky;
    top:76px;
    z-index:1;
    display:flex;
    gap:8px;
    align-items:center;
    padding:12px 18px;
    border-bottom:1px solid var(--ann-color-border);
    background:color-mix(in srgb,var(--ann-color-surface) 90%,transparent);
  }
  button{
    border:1px solid var(--ann-color-border);
    border-radius:999px;
    background:var(--ann-color-surface);
    color:var(--ann-color-text);
    padding:7px 10px;
    font:inherit;
    font-weight:750;
    cursor:pointer;
    transition:transform .16s ease,box-shadow .16s ease,opacity .16s ease;
  }
  button:not(:disabled):hover{
    transform:translateY(-1px);
    box-shadow:0 8px 18px color-mix(in srgb,#000 12%,transparent);
  }
  button:disabled{
    opacity:.45;
    cursor:not-allowed;
  }
  .list{
    display:grid;
    gap:12px;
    padding:18px;
  }
  .row{
    border:1px solid var(--ann-color-border);
    border-radius:18px;
    background:
      linear-gradient(145deg,
        color-mix(in srgb,var(--ann-color-surface) 96%,var(--ann-color-primary)),
        var(--ann-color-surface));
    padding:14px;
    box-shadow:0 10px 28px color-mix(in srgb,#000 8%,transparent);
  }
  .row:focus-visible,button:focus-visible,input:focus-visible{
    outline:2px solid var(--ann-color-focus);
    outline-offset:2px;
  }
  .row-head{
    display:flex;
    justify-content:space-between;
    gap:8px;
    align-items:center;
    margin-bottom:10px;
  }
  .row-head span{
    font-size:11px;
    color:var(--ann-color-text-muted);
  }
  code{
    font-size:11px;
    color:var(--ann-color-text-muted);
  }
  .diff{
    display:grid;
    border:1px solid var(--ann-color-border);
    border-radius:12px;
    overflow:hidden;
  }
  .diff>div{
    display:grid;
    grid-template-columns:130px 1fr 1fr;
  }
  .diff span,.diff b{
    padding:8px;
    border-bottom:1px solid var(--ann-color-border);
    overflow-wrap:anywhere;
  }
  .diff>div:last-child span{
    border-bottom:0;
  }
  .diff-head{
    background:var(--ann-color-bg);
    font-size:11px;
    text-transform:uppercase;
    color:var(--ann-color-text-muted);
  }
  [data-diff=changed] span{
    background:color-mix(in srgb,var(--ann-color-warning) 16%,transparent);
  }
  menu{
    display:flex;
    justify-content:flex-end;
    gap:8px;
    margin:12px 0 0;
    padding:0;
  }
  .empty{
    padding:34px;
    text-align:center;
  }
  .live{
    position:absolute;
    width:1px;
    height:1px;
    overflow:hidden;
    clip-path:inset(50%);
  }
  @media (max-width:760px){
    .backdrop{
      padding:8px;
    }
    .dialog{
      inline-size:100%;
      max-block-size:calc(100vh - 16px);
      border-radius:16px;
    }
    .batch,.row-head,menu{
      align-items:stretch;
      flex-direction:column;
    }
    .diff>div{
      grid-template-columns:88px 1fr 1fr;
    }
  }`;

export const conflictReviewA11yNotes = (): readonly string[] => [
  'Dialog exposes role dialog and aria-labelledby on the visible heading.',
  'Opening the review schedules focus for the first selectable conflict row checkbox.',
  'Escape closes from the dialog surface without requiring pointer movement.',
  'The live region announces conflict count and resolution outcomes from the store.',
  'Batch actions remain disabled until at least one row is selected.',
  'Every row has a stable data-id so tests and keyboard users can track the active conflict.',
  'Changed cells use data-diff changed for CSS and assistive-test assertions.',
  'The merge editor is inline, preserving context instead of opening a second modal layer.',
  'Local and remote timestamps stay visible above each compact diff table.',
  'The close button has an explicit aria-label independent of its visual glyph.',
  'Checkbox labels include resource kind and id for screen-reader disambiguation.',
  'The list region has an aria-label separate from the modal heading.',
  'The diff region uses table roles while keeping lightweight semantic markup.',
  'Hover lift is decorative only; focus-visible outlines carry keyboard affordance.',
  'Empty state confirms reconciliation when the final conflict has been resolved.',
  'Selected batch resolution routes through store methods for consistent announcements.',
  'Per-row actions are buttons, not links, because they mutate conflict state.',
  'Merge navigation dispatches back to the list without losing store selection state.',
  'The backdrop remains fixed above extension UI with a single top-level stacking context.',
  'The review surface uses existing design tokens, avoiding a separate theme system.',
];

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const defineSpConflictReview = (): void => {
  if (customElements.get('sp-conflict-review') === undefined)
    customElements.define('sp-conflict-review', SpConflictReview);
};
defineSpConflictReview();
