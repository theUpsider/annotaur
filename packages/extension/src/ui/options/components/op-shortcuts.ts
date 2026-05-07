// @requirement FR-033 A11Y-001

export interface CommandsApi {
  getAll(): Promise<
    readonly { readonly name?: string; readonly description?: string; readonly shortcut?: string }[]
  >;
}
export interface RuntimeInfoApi {
  getBrowserInfo?: () => Promise<{ readonly name?: string }>;
}
export class OpShortcuts extends HTMLElement {
  #commandsApi: CommandsApi | null = null;
  #runtimeApi: RuntimeInfoApi | null = null;
  #status = 'Loading shortcuts';
  #lastHref = 'chrome://extensions/shortcuts';
  set commandsApi(next: CommandsApi | null) {
    this.#commandsApi = next;
    if (this.isConnected) void this.#render();
  }
  set runtimeApi(next: RuntimeInfoApi | null) {
    this.#runtimeApi = next;
    if (this.isConnected) void this.#render();
  }
  async connectedCallback(): Promise<void> {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    await this.#render();
  }
  async #render(): Promise<void> {
    let commands: readonly {
      readonly name?: string;
      readonly description?: string;
      readonly shortcut?: string;
    }[] = [];
    try {
      commands = (await this.#commandsApi?.getAll()) ?? [];
      this.#status =
        commands.length === 0
          ? 'No commands are registered.'
          : `${commands.length} commands loaded.`;
    } catch (error) {
      this.#status = error instanceof Error ? error.message : 'Could not load shortcuts.';
    }
    const browser = await this.#runtimeApi?.getBrowserInfo?.().catch(() => undefined);
    const href = browser?.name?.toLowerCase().includes('firefox')
      ? 'about:addons'
      : 'chrome://extensions/shortcuts';
    this.#lastHref = href;
    this.shadowRoot!.innerHTML = `<style>${styles()}</style><section id="op-panel-shortcuts" role="tabpanel" aria-labelledby="op-tab-shortcuts"><h2>Shortcuts</h2><p role="status" class="muted">${this.#status}</p><button class="reload" type="button">Reload shortcuts</button><table><thead><tr><th>Name</th><th>Description</th><th>Binding</th><th></th></tr></thead><tbody>${commands.map((command) => `<tr><td>${command.name ?? 'Command'}</td><td>${command.description ?? ''}</td><td><kbd>${command.shortcut || 'Not set'}</kbd></td><td><a href="${href}" aria-label="Change shortcut for ${command.name ?? 'command'}">Change</a></td></tr>`).join('')}</tbody></table><p class="native">Native shortcut manager: <a href="${this.#lastHref}">${this.#lastHref}</a></p></section>`;
    this.shadowRoot!.querySelector('.reload')?.addEventListener('click', () => {
      this.#status = 'Reloading shortcuts';
      void this.#render();
      this.dispatchEvent(
        new CustomEvent('annotaur:shortcuts-reload', { bubbles: true, composed: true }),
      );
    });
  }
}
const styles = (): string =>
  `:host{display:block}.muted,.native{color:var(--ann-color-text-muted)}.reload{border:1px solid var(--ann-color-border);border-radius:10px;background:var(--ann-color-surface);color:var(--ann-color-text);padding:8px 10px;margin-bottom:10px}table{width:100%;border-collapse:collapse;background:var(--ann-color-surface);border-radius:14px;overflow:hidden}th,td{padding:12px;border-bottom:1px solid var(--ann-color-border);text-align:left}kbd{border:1px solid var(--ann-color-border);border-radius:6px;padding:2px 6px;background:var(--ann-color-bg)}a{color:var(--ann-color-primary)}a:focus-visible,.reload:focus-visible{outline:3px solid var(--ann-color-focus);outline-offset:2px}`;
if (customElements.get('op-shortcuts') === undefined)
  customElements.define('op-shortcuts', OpShortcuts);
