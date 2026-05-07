// @requirement NFR-001

export class AnnTab extends HTMLElement {
  static observedAttributes = ['label'];
}
export function defineAnnTab(): void {
  if (customElements.get('ann-tab') === undefined) customElements.define('ann-tab', AnnTab);
}

export function getAnnTabsStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family);color:var(--ann-color-text)}.tabs{display:grid;gap:var(--ann-space-md)}.tabs.vertical{grid-template-columns:max-content 1fr;align-items:start}.list{display:flex;gap:var(--ann-space-xs);border-bottom:1px solid var(--ann-color-border)}.vertical .list{flex-direction:column;border-bottom:0;border-right:1px solid var(--ann-color-border);padding-right:var(--ann-space-sm)}button[role='tab']{border:0;border-bottom:2px solid transparent;background:transparent;color:var(--ann-color-text-muted);font:inherit;font-weight:var(--ann-font-weight-semibold);padding:10px 12px;cursor:pointer;border-radius:var(--ann-radius-sm) var(--ann-radius-sm) 0 0}button[aria-selected='true']{color:var(--ann-color-text);border-color:var(--ann-color-primary)}button:hover{background:color-mix(in srgb,var(--ann-color-text) 8%,transparent)}button:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}.panels{min-inline-size:0}.panel{line-height:var(--ann-line-height-normal)}.panel[hidden]{display:none}`;
}

export class AnnTabs extends HTMLElement {
  static observedAttributes = ['default-selected', 'orientation'];
  #selected = 0;
  #tablist: HTMLElement | null = null;
  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest('button[data-index]');
    if (button instanceof HTMLButtonElement) this.#select(Number(button.dataset.index), true);
  };
  #onKeydown = (event: KeyboardEvent): void => this.#handleKey(event);
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#selected = Number(this.getAttribute('default-selected') ?? '0') || 0;
    this.#render();
  }
  disconnectedCallback(): void {
    this.#tablist?.removeEventListener('click', this.#onClick);
    this.#tablist?.removeEventListener('keydown', this.#onKeydown);
  }
  attributeChangedCallback(): void {
    if (this.shadowRoot !== null) this.#render();
  }
  #tabs(): AnnTab[] {
    return Array.from(this.querySelectorAll('ann-tab'));
  }
  #orientation(): 'horizontal' | 'vertical' {
    return this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal';
  }
  #render(): void {
    const tabs = this.#tabs();
    const orientation = this.#orientation();
    this.#selected = Math.min(Math.max(0, this.#selected), Math.max(0, tabs.length - 1));
    const buttons = tabs
      .map(
        (tab, index) =>
          `<button role="tab" id="ann-tab-${index}" data-index="${index}" aria-controls="ann-panel-${index}" aria-selected="${index === this.#selected}" tabindex="${index === this.#selected ? 0 : -1}">${tab.getAttribute('label') ?? `Tab ${index + 1}`}</button>`,
      )
      .join('');
    const panels = tabs
      .map(
        (tab, index) =>
          `<section class="panel" role="tabpanel" id="ann-panel-${index}" aria-labelledby="ann-tab-${index}" ${index === this.#selected ? '' : 'hidden'}>${tab.innerHTML}</section>`,
      )
      .join('');
    this.shadowRoot!.innerHTML = `<style>${getAnnTabsStyles()}</style><div class="tabs ${orientation}" data-orientation="${orientation}"><div class="list" role="tablist" aria-orientation="${orientation}">${buttons}</div><div class="panels">${panels}</div></div>`;
    this.#tablist = this.shadowRoot!.querySelector('.list');
    this.#tablist?.addEventListener('click', this.#onClick);
    this.#tablist?.addEventListener('keydown', this.#onKeydown);
  }
  #select(index: number, focus = false): void {
    const tabs = this.#tabs();
    if (index < 0 || index >= tabs.length) return;
    this.#selected = index;
    this.#render();
    if (focus)
      this.shadowRoot!.querySelector<HTMLButtonElement>(`button[data-index="${index}"]`)?.focus();
    this.dispatchEvent(
      new CustomEvent('annotaur:tab-change', { bubbles: true, composed: true, detail: { index } }),
    );
  }
  #handleKey(event: KeyboardEvent): void {
    const tabs = this.#tabs();
    if (tabs.length === 0) return;
    const vertical = this.#orientation() === 'vertical';
    const nextKeys = vertical ? ['ArrowDown'] : ['ArrowRight'];
    const prevKeys = vertical ? ['ArrowUp'] : ['ArrowLeft'];
    if (nextKeys.includes(event.key)) {
      event.preventDefault();
      this.#select((this.#selected + 1) % tabs.length, true);
    } else if (prevKeys.includes(event.key)) {
      event.preventDefault();
      this.#select((this.#selected - 1 + tabs.length) % tabs.length, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.#select(0, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.#select(tabs.length - 1, true);
    }
  }
}

export function defineAnnTabs(): void {
  defineAnnTab();
  if (customElements.get('ann-tabs') === undefined) customElements.define('ann-tabs', AnnTabs);
}
defineAnnTabs();
