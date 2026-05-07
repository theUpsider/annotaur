// @requirement FR-021 FR-034 FR-035 FR-036 A11Y-001

import type { SettingsStore } from '../data/settings-store.js';

export class OpSync extends HTMLElement {
  #store: SettingsStore | null = null;
  #unsubscribe: (() => void) | undefined;
  #confirmClear = false;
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
  #render(): void {
    if (this.shadowRoot === null) return;
    const state = this.#store?.state;
    const webdav = state?.settings.webdav;
    this.shadowRoot.innerHTML = `<style>${styles()}</style><section id="op-panel-sync" role="tabpanel" aria-labelledby="op-tab-sync"><h2>Sync</h2><p class="muted">Bring your own WebDAV endpoint; credentials stay in extension storage.</p><ann-input name="url" type="url" label="WebDAV URL" value="${webdav?.url ?? ''}" error="${state?.errors.find((error) => error.includes('URL')) ?? ''}"></ann-input><ann-input name="username" label="Username" value="${webdav?.username ?? ''}"></ann-input><ann-input name="password" type="password" label="Password" value="${webdav?.password ?? ''}" error="${state?.errors.find((error) => error.includes('Password')) ?? ''}"></ann-input><label class="check"><input name="syncOnChange" type="checkbox" ${webdav?.syncOnChange === false ? '' : 'checked'}>Sync after changes</label><ann-input name="interval" type="number" min="1" max="1440" step="1" label="Sync interval minutes" value="${state?.settings.sync.intervalMinutes ?? 15}" error="${state?.errors.find((error) => error.includes('interval')) ?? ''}"></ann-input><div class="buttons"><ann-button class="test">Test connection</ann-button><ann-button class="run-now" variant="secondary">Sync now</ann-button><ann-button class="clear" variant="secondary">Clear credentials</ann-button></div><p class="muted" role="status">Last sync: ${webdav?.lastSync === undefined ? 'Never' : new Date(webdav.lastSync).toLocaleString()}</p>${this.#confirmClear ? `<ann-dialog open heading="Clear credentials"><p>Remove URL, username, and password?</p><ann-button class="confirm-clear" variant="danger">Clear now</ann-button><ann-button class="cancel-clear" variant="ghost">Cancel</ann-button></ann-dialog>` : ''}</section>`;
    this.shadowRoot
      .querySelectorAll('ann-input')
      .forEach((input) => input.addEventListener('annotaur:input', (event) => this.#input(event)));
    this.shadowRoot
      .querySelector<HTMLInputElement>('input[name="syncOnChange"]')
      ?.addEventListener('change', (event) =>
        this.#store?.actions.setWebdav({
          syncOnChange: (event.currentTarget as HTMLInputElement).checked,
        }),
      );
    this.shadowRoot.querySelector('.test')?.addEventListener('annotaur:button-click', () => {
      void this.#test();
    });
    this.shadowRoot.querySelector('.run-now')?.addEventListener('annotaur:button-click', () => {
      void this.#runNow();
    });
    this.shadowRoot
      .querySelector('.clear')
      ?.addEventListener('annotaur:button-click', () => this.#openClearDialog());
    this.shadowRoot
      .querySelector('.confirm-clear')
      ?.addEventListener('annotaur:button-click', () => this.#clearCredentials());
    this.shadowRoot
      .querySelector('.cancel-clear')
      ?.addEventListener('annotaur:button-click', () => this.#closeClearDialog());
  }
  #input(event: Event): void {
    const detail = (event as CustomEvent<{ value: string; name: string }>).detail;
    if (detail.name === 'interval') this.#store?.actions.setSyncInterval(Number(detail.value));
    if (detail.name === 'url' || detail.name === 'username' || detail.name === 'password')
      this.#store?.actions.setWebdav({ [detail.name]: detail.value });
  }
  async #test(): Promise<void> {
    if ((this.#store?.state.errors.length ?? 0) > 0) {
      this.#toast('Fix validation errors before testing.');
      return;
    }
    const result = await this.#store?.actions.testWebdavConnection();
    this.#toast(
      result?.ok ? `Connected in ${result.latencyMs} ms` : (result?.error ?? 'Connection failed'),
    );
  }
  async #runNow(): Promise<void> {
    const result = await this.#store?.actions.runSyncNow();
    if (result === undefined) return;
    this.#toast(
      result.errors.length === 0
        ? `Synced ${result.pushed + result.pulled + result.deletedRemote + result.deletedLocal} changes.`
        : (result.errors[0]?.message ?? 'Sync failed'),
    );
  }
  #openClearDialog(): void {
    this.#confirmClear = true;
    this.#render();
  }
  #closeClearDialog(): void {
    this.#confirmClear = false;
    this.#render();
  }
  #clearCredentials(): void {
    this.#store?.actions.setWebdav({ url: '', username: '', password: '' });
    this.#confirmClear = false;
    this.#toast('Credentials cleared.');
    this.#render();
  }
  #toast(message: string): void {
    this.dispatchEvent(
      new CustomEvent('annotaur:toast', { detail: { message }, bubbles: true, composed: true }),
    );
  }
}
const styles = (): string =>
  `:host{display:block}section{display:grid;gap:14px}.buttons{display:flex;gap:10px;flex-wrap:wrap}.check{display:flex;gap:10px;align-items:center}.muted{color:var(--ann-color-text-muted);font-size:13px}ann-dialog p{margin:0 0 12px}`;
if (customElements.get('op-sync') === undefined) customElements.define('op-sync', OpSync);
