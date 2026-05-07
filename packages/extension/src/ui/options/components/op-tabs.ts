// @requirement FR-030 A11Y-001 A11Y-002

const tabs = ['general', 'sync', 'shortcuts', 'data'] as const;
export type OptionsTab = (typeof tabs)[number];

export class OpTabs extends HTMLElement {
  #active: OptionsTab = tabFromHash();
  #focusedIndex = tabs.indexOf(this.#active);
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    window.addEventListener('hashchange', this.#onHash);
    this.#render();
  }
  disconnectedCallback(): void {
    window.removeEventListener('hashchange', this.#onHash);
  }
  #onHash = (): void => {
    this.#active = tabFromHash();
    this.#render();
  };
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${styles()}</style><nav role="tablist" aria-label="Options sections">${tabs.map((tab, index) => `<button role="tab" id="op-tab-${tab}" aria-controls="op-panel-${tab}" aria-selected="${tab === this.#active}" tabindex="${index === this.#focusedIndex ? '0' : '-1'}" data-tab="${tab}">${label(tab)}</button>`).join('')}</nav>`;
    this.shadowRoot!.querySelectorAll<HTMLButtonElement>('button').forEach((button, index) => {
      button.addEventListener('click', () => {
        const tab = button.dataset.tab;
        if (isTab(tab)) this.#select(tab, index);
      });
      button.addEventListener('keydown', (event) => this.#onKey(event, index));
    });
  }
  #select(tab: OptionsTab, index: number): void {
    this.#active = tab;
    this.#focusedIndex = index;
    window.location.hash = tab;
    this.dispatchEvent(
      new CustomEvent('annotaur:tab-change', {
        detail: { tab },
        bubbles: true,
        composed: true,
      }),
    );
    this.#render();
  }
  #onKey(event: KeyboardEvent, index: number): void {
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    this.#focusedIndex = next;
    const button = this.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')[next];
    button?.focus();
    if (event.key === 'Home' || event.key === 'End') this.#select(tabs[next]!, next);
  }
}
export const tabFromHash = (): OptionsTab => {
  const value = window.location.hash.slice(1);
  return isTab(value) ? value : 'general';
};
const isTab = (value: unknown): value is OptionsTab =>
  typeof value === 'string' && tabs.includes(value as OptionsTab);
const label = (tab: OptionsTab): string => tab[0]!.toUpperCase() + tab.slice(1);
const styles = (): string =>
  `:host{display:block}nav{display:flex;gap:8px;flex-wrap:wrap}button{border:1px solid var(--ann-color-border);background:var(--ann-color-surface);color:var(--ann-color-text);border-radius:999px;padding:10px 14px;font:inherit;cursor:pointer}button[aria-selected='true']{background:var(--ann-color-primary);color:var(--ann-color-primary-text)}button:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}`;
if (customElements.get('op-tabs') === undefined) customElements.define('op-tabs', OpTabs);
