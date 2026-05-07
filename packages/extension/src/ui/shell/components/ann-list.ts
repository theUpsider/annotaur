// @requirement NFR-001

export interface AnnListItem {
  readonly id: string;
  readonly label: string;
  readonly data?: unknown;
}
export type AnnListRenderRow = (item: AnnListItem, index: number) => HTMLElement;

export function getAnnListStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family);color:var(--ann-color-text)}.viewport{position:relative;overflow:auto;max-block-size:320px;border:1px solid var(--ann-color-border);border-radius:var(--ann-radius-md);background:var(--ann-color-surface)}.spacer{position:relative}.row{box-sizing:border-box;display:flex;align-items:center;padding:0 var(--ann-space-md);border-bottom:1px solid color-mix(in srgb,var(--ann-color-border) 72%,transparent);cursor:pointer}.row:hover,.row[aria-selected='true']{background:color-mix(in srgb,var(--ann-color-primary) 10%,transparent)}.row:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:-3px}.window{position:absolute;inset-inline:0;top:0}.nonvirtual{position:static}`;
}

export class AnnList extends HTMLElement {
  static observedAttributes = ['row-height'];
  #items: ReadonlyArray<AnnListItem> = [];
  #viewport: HTMLElement | null = null;
  #active = 0;
  #start = 0;
  renderRow: AnnListRenderRow = (item) => {
    const row = document.createElement('div');
    row.textContent = item.label;
    row.setAttribute('role', 'option');
    return row;
  };
  #onScroll = (): void => {
    this.#updateWindow();
  };
  #onKeydown = (event: KeyboardEvent): void => this.#handleKey(event);
  #onClick = (event: Event): void => {
    const row = (event.target as Element).closest<HTMLElement>('[data-index]');
    if (row !== null) {
      this.#active = Number(row.dataset.index);
      this.#activate();
      this.#renderRows();
    }
  };
  get items(): ReadonlyArray<AnnListItem> {
    return this.#items;
  }
  set items(next: ReadonlyArray<AnnListItem>) {
    this.#items = next;
    this.#active = Math.min(this.#active, Math.max(0, next.length - 1));
    this.#renderRows();
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  disconnectedCallback(): void {
    this.#viewport?.removeEventListener('scroll', this.#onScroll);
    this.#viewport?.removeEventListener('keydown', this.#onKeydown);
    this.#viewport?.removeEventListener('click', this.#onClick);
  }
  attributeChangedCallback(): void {
    this.#renderRows();
  }
  #rowHeight(): number {
    const value = Number(this.getAttribute('row-height'));
    return Number.isFinite(value) && value > 0 ? value : 36;
  }
  #virtual(): boolean {
    return this.#items.length >= 100;
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnListStyles()}</style><div class="viewport" role="listbox" tabindex="0"><div class="spacer"><div class="window"></div></div></div>`;
    this.#viewport = this.shadowRoot!.querySelector('.viewport');
    this.#viewport?.addEventListener('scroll', this.#onScroll);
    this.#viewport?.addEventListener('keydown', this.#onKeydown);
    this.#viewport?.addEventListener('click', this.#onClick);
    this.#renderRows();
  }
  #visibleCount(): number {
    const height = this.#viewport?.clientHeight || 320;
    return Math.ceil(height / this.#rowHeight()) + 4;
  }
  #updateWindow(): void {
    if (!this.#virtual()) return;
    const next = Math.floor((this.#viewport?.scrollTop ?? 0) / this.#rowHeight());
    if (next !== this.#start) {
      this.#start = next;
      this.#renderRows();
    }
  }
  #renderRows(): void {
    if (this.shadowRoot === null) return;
    const spacer = this.shadowRoot.querySelector<HTMLElement>('.spacer');
    const win = this.shadowRoot.querySelector<HTMLElement>('.window');
    if (spacer === null || win === null) return;
    const rowHeight = this.#rowHeight();
    const virtual = this.#virtual();
    const count = virtual ? this.#visibleCount() : this.#items.length;
    const start = virtual ? Math.min(this.#start, Math.max(0, this.#items.length - count)) : 0;
    const end = Math.min(this.#items.length, start + count);
    spacer.style.height = virtual ? `${this.#items.length * rowHeight}px` : 'auto';
    win.className = virtual ? 'window' : 'window nonvirtual';
    win.style.transform = virtual ? `translateY(${start * rowHeight}px)` : '';
    win.replaceChildren();
    for (let index = start; index < end; index++) {
      const item = this.#items[index];
      if (item === undefined) continue;
      const row = this.renderRow(item, index);
      row.classList.add('row');
      row.style.height = `${rowHeight}px`;
      row.dataset.index = String(index);
      row.tabIndex = index === this.#active ? 0 : -1;
      row.setAttribute('aria-selected', String(index === this.#active));
      if (!row.hasAttribute('role')) row.setAttribute('role', 'option');
      win.append(row);
    }
  }
  #focusActive(): void {
    const row = this.shadowRoot?.querySelector<HTMLElement>(`[data-index="${this.#active}"]`);
    row?.focus();
  }
  #move(index: number): void {
    this.#active = Math.min(Math.max(0, index), Math.max(0, this.#items.length - 1));
    if (this.#virtual() && this.#viewport !== null)
      this.#viewport.scrollTop = this.#active * this.#rowHeight();
    this.#renderRows();
    this.#focusActive();
  }
  #handleKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.#move(this.#active + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.#move(this.#active - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.#move(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.#move(this.#items.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.#activate();
    }
  }
  #activate(): void {
    const item = this.#items[this.#active];
    if (item !== undefined)
      this.dispatchEvent(
        new CustomEvent('annotaur:list-activate', {
          bubbles: true,
          composed: true,
          detail: { item, index: this.#active },
        }),
      );
  }
}

export function defineAnnList(): void {
  if (customElements.get('ann-list') === undefined) customElements.define('ann-list', AnnList);
}
defineAnnList();
