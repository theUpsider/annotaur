// @requirement FR-032 FR-037 FR-038 A11Y-001

import type { SettingsStore } from '../data/settings-store.js';

export class OpGeneral extends HTMLElement {
  #store: SettingsStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #privacyExpanded = false;

  set store(next: SettingsStore) {
    this.#unsubscribe?.();
    this.#store = next;
    this.#unsubscribe = next.subscribe(() => this.#render());
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }

  disconnectedCallback(): void {
    this.#unsubscribe?.();
  }

  #hasWritableSettings(): boolean {
    return this.#store !== null;
  }

  #handleThemeChange(select: HTMLSelectElement): void {
    if (!this.#hasWritableSettings()) return;
    if (select.value === 'system' || select.value === 'light' || select.value === 'dark') {
      this.#store?.actions.setTheme(select.value);
    }
  }
  #handleTelemetryChange(event: Event): void {
    if (!this.#hasWritableSettings()) return;
    this.#store?.actions.setTelemetry((event.currentTarget as HTMLInputElement).checked);
  }
  #togglePrivacy(): void {
    this.#privacyExpanded = !this.#privacyExpanded;
    this.#render();
    this.dispatchEvent(
      new CustomEvent('annotaur:privacy-toggle', {
        detail: { open: this.#privacyExpanded },
        bubbles: true,
        composed: true,
      }),
    );
  }
  #render(): void {
    if (this.shadowRoot === null) return;
    const settings = this.#store?.state.settings;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><section id="op-panel-general" role="tabpanel" aria-labelledby="op-tab-general"><h2>General</h2><label>Theme<select aria-label="Theme preference"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label><label class="check"><input type="checkbox" aria-describedby="telemetry-help" ${settings?.privacy.telemetryOptIn ? 'checked' : ''}>Share anonymous diagnostics</label><p id="telemetry-help" class="muted">Telemetry is off by default. Diagnostics never include annotation text.</p><button class="privacy" type="button" aria-expanded="${this.#privacyExpanded}">Privacy details</button>${this.#privacyExpanded ? '<p class="privacy-copy">Annotaur stores annotations locally and only syncs to your configured WebDAV endpoint.</p>' : ''}<article><h3>About Annotaur</h3><p>Version 0.1.0 · David Fischer · PolyForm Noncommercial 1.0.0</p><p><a href="https://github.com/theUpsider/annotaur">Repository</a> · <a href="#privacy">Privacy policy</a></p></article></section>`;
    const select = this.shadowRoot.querySelector('select');
    if (select !== null && settings !== undefined) select.value = settings.theme;
    select?.addEventListener('change', () => this.#handleThemeChange(select));
    this.shadowRoot
      .querySelector('input')
      ?.addEventListener('change', (event) => this.#handleTelemetryChange(event));
    this.shadowRoot
      .querySelector('.privacy')
      ?.addEventListener('click', () => this.#togglePrivacy());
  }
}
const styles = (): string =>
  `:host{display:block}section{display:grid;gap:16px}.muted,.privacy-copy{color:var(--ann-color-text-muted)}label{display:grid;gap:6px;font-weight:700}select{height:40px;border:1px solid var(--ann-color-border);border-radius:10px;background:var(--ann-color-surface);color:var(--ann-color-text);padding:0 10px}.check{display:flex;align-items:center;gap:10px}.privacy{justify-self:start;border:1px solid var(--ann-color-border);border-radius:10px;background:var(--ann-color-surface);color:var(--ann-color-text);padding:8px 10px}article{border:1px solid var(--ann-color-border);border-radius:18px;padding:16px;background:var(--ann-color-surface)}a{color:var(--ann-color-primary)}`;
if (customElements.get('op-general') === undefined) customElements.define('op-general', OpGeneral);
