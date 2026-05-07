// @requirement FR-101 A11Y-021

import type { ConflictsStore, ConflictsState } from '../stores/conflicts-store.js';

export class SpConflictBadge extends HTMLElement {
  #store: ConflictsStore | null = null;
  #unsubscribe: (() => void) | undefined;

  set store(next: ConflictsStore | null) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next?.subscribe((state) => this.#render(state));
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render(this.#store?.state);
    void this.#store?.actions.refresh();
  }

  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }

  #render(state: ConflictsState | undefined): void {
    if (this.shadowRoot === null) return;
    const count = state?.count ?? 0;
    if (count === 0) {
      this.shadowRoot.innerHTML = `<style>${styles()}</style><span class="live" aria-live="polite">No conflicts</span>`;
      return;
    }
    const label = `${count} conflicts ready for review`;
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <aside aria-label="${escapeHtml(label)}">
        <span class="dot" aria-hidden="true"></span>
        <strong>${count}</strong>
        <span>conflict${count === 1 ? '' : 's'}</span>
        <button type="button">Review</button>
      </aside>
      <span class="live" aria-live="polite">${escapeHtml(label)}</span>`;
    this.shadowRoot.querySelector('button')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('sp-conflicts-review', { bubbles: true, composed: true }));
    });
  }
}

const styles = (): string =>
  `:host{
    display:inline-flex;
  }
  aside{
    display:inline-flex;
    align-items:center;
    gap:5px;
    border:1px solid color-mix(in srgb,var(--ann-color-danger) 45%,var(--ann-color-border));
    border-radius:999px;
    background:
      linear-gradient(135deg,
        color-mix(in srgb,var(--ann-color-danger) 16%,var(--ann-color-surface)),
        var(--ann-color-surface));
    color:var(--ann-color-text);
    padding:3px 4px 3px 8px;
    box-shadow:0 5px 18px color-mix(in srgb,var(--ann-color-danger) 20%,transparent);
    transition:transform .16s ease,box-shadow .16s ease;
  }
  aside:hover{
    transform:translateY(-1px);
    box-shadow:0 8px 22px color-mix(in srgb,var(--ann-color-danger) 24%,transparent);
  }
  .dot{
    inline-size:7px;
    block-size:7px;
    border-radius:50%;
    background:var(--ann-color-danger);
    box-shadow:0 0 0 4px color-mix(in srgb,var(--ann-color-danger) 16%,transparent);
  }
  strong{
    font-variant-numeric:tabular-nums;
  }
  span{
    font-size:11px;
  }
  button{
    border:0;
    border-radius:999px;
    padding:3px 8px;
    background:var(--ann-color-danger);
    color:#fff;
    font:inherit;
    font-weight:800;
    cursor:pointer;
  }
  button:hover{
    filter:brightness(1.04);
  }
  button:focus-visible{
    outline:2px solid var(--ann-color-focus);
    outline-offset:2px;
  }
  .live{
    position:absolute;
    width:1px;
    height:1px;
    overflow:hidden;
    clip-path:inset(50%);
  }`;

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const defineSpConflictBadge = (): void => {
  if (customElements.get('sp-conflict-badge') === undefined)
    customElements.define('sp-conflict-badge', SpConflictBadge);
};
defineSpConflictBadge();
