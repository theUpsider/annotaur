// @requirement FR-017 A11Y-001 A11Y-006

export class ShortcutHelpDialog extends HTMLElement {
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  open(): void {
    this.shadowRoot?.querySelector('ann-dialog')?.setAttribute('open', '');
  }
  close(): void {
    this.shadowRoot?.querySelector('ann-dialog')?.removeAttribute('open');
  }
  #render(): void {
    if (this.shadowRoot === null) return;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><ann-dialog aria-label="Keyboard shortcuts"><section><h2>Keyboard shortcuts</h2><table><tbody>${rows()
      .map(([keys, action]) => `<tr><th scope="row"><kbd>${keys}</kbd></th><td>${action}</td></tr>`)
      .join(
        '',
      )}</tbody></table><ann-button class="close">Close</ann-button></section></ann-dialog>`;
    this.shadowRoot.querySelector('.close')?.addEventListener('click', () => this.close());
    this.shadowRoot.querySelector('ann-dialog')?.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key === 'Escape') this.close();
    });
  }
}
const rows = (): readonly (readonly [string, string])[] => [
  ['⌘/Ctrl F', 'Focus search'],
  ['⌘/Ctrl ⇧ F', 'Toggle filters'],
  ['?', 'Open this help'],
  ['↑ / ↓', 'Move between annotations'],
  ['Enter', 'Jump to annotation'],
  ['Space', 'Toggle selection'],
  ['Shift ↑ / ↓', 'Extend selection'],
  ['Delete', 'Delete selected annotations'],
  ['Escape', 'Clear selection'],
];
const styles = (): string =>
  `section{min-width:280px;display:grid;gap:14px}h2{margin:0;font-size:19px}table{border-collapse:collapse;width:100%}th,td{padding:8px;border-bottom:1px solid var(--ann-color-border);text-align:left;font-size:13px}kbd{border:1px solid var(--ann-color-border);border-radius:6px;padding:2px 6px;background:var(--ann-color-surface);font-weight:800}.close{justify-self:end}`;
export const defineShortcutHelpDialog = (): void => {
  if (customElements.get('sp-shortcut-help-dialog') === undefined)
    customElements.define('sp-shortcut-help-dialog', ShortcutHelpDialog);
};
defineShortcutHelpDialog();
