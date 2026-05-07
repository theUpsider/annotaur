// @requirement FR-030 FR-032 A11Y-001 A11Y-004

import browser from 'webextension-polyfill';
import { mountShell, type ShellHandle } from '@/ui/shell/index.js';
import type { SettingsStore } from '../data/settings-store.js';
import { tabFromHash } from '../components/op-tabs.js';
import '../components/index.js';
import type { OpGeneral } from '../components/op-general.js';
import type { OpSync } from '../components/op-sync.js';
import type { OpShortcuts } from '../components/op-shortcuts.js';
import type { OpData, DataClient } from '../components/op-data.js';

export interface OptionsHandle {
  readonly shell: ShellHandle;
  readonly root: HTMLElement;
  dispose(): void;
}

export const mountOptions = async (
  container: HTMLElement,
  store: SettingsStore,
  dataClient: DataClient,
): Promise<OptionsHandle> => {
  const shell = mountShell({
    container,
    rootId: 'annotaur-options-root',
    theme: store.state.settings.theme,
  });
  shell.root.classList.add('annotaur-options');
  // Decision: hash-routing keeps options deeplinks shareable without a router dependency.
  shell.root.innerHTML = `<style>${styles()}</style><header><h1>Annotaur settings</h1><p>Quiet control center for private annotations.</p></header><op-tabs></op-tabs><main><op-general data-panel="general"></op-general><op-sync data-panel="sync"></op-sync><op-shortcuts data-panel="shortcuts"></op-shortcuts><op-data data-panel="data"></op-data></main>`;
  const general = shell.root.querySelector<OpGeneral>('op-general');
  const sync = shell.root.querySelector<OpSync>('op-sync');
  const shortcuts = shell.root.querySelector<OpShortcuts>('op-shortcuts');
  const data = shell.root.querySelector<OpData>('op-data');
  if (general !== null) general.store = store;
  if (sync !== null) sync.store = store;
  if (shortcuts !== null) {
    shortcuts.commandsApi = browser.commands;
    shortcuts.runtimeApi = browser.runtime;
  }
  if (data !== null) {
    data.store = store;
    data.client = dataClient;
  }
  const updatePanels = (): void =>
    shell.root.querySelectorAll<HTMLElement>('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== tabFromHash();
    });
  updatePanels();
  window.addEventListener('hashchange', updatePanels);
  shell.root.addEventListener('annotaur:tab-change', updatePanels);
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = store.subscribe((state) => {
    shell.themeController.apply(state.settings.theme, document.documentElement);
    if (!state.isLoaded) return;
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    // Decision: 400 ms autosave debounce balances quick feedback with storage churn.
    saveTimer = setTimeout(() => {
      void store.actions.save().then((saved) => {
        if (saved) shell.liveRegion.announce('Saved');
      });
    }, 400);
  });
  shell.root.addEventListener('annotaur:toast', (event) => {
    const message = (event as CustomEvent<{ message: string }>).detail.message;
    shell.toastHost.show({ variant: 'info', message });
  });
  await store.actions.load();
  return {
    shell,
    root: shell.root,
    dispose() {
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      unsubscribe();
      window.removeEventListener('hashchange', updatePanels);
      shell.root.removeEventListener('annotaur:tab-change', updatePanels);
      shell.dispose();
    },
  };
};
const styles = (): string =>
  `.annotaur-options{min-height:100vh;display:grid;grid-template-rows:auto auto 1fr;gap:22px;max-width:980px;margin:0 auto;padding:32px;background:radial-gradient(circle at 0 0,color-mix(in srgb,var(--ann-color-primary) 16%,transparent),transparent 30%),var(--ann-color-bg);font-family:var(--ann-font-family);color:var(--ann-color-text)}header h1{margin:0;font-size:40px;letter-spacing:-.06em}header p{color:var(--ann-color-text-muted)}main{border:1px solid var(--ann-color-border);border-radius:24px;padding:24px;background:color-mix(in srgb,var(--ann-color-surface) 94%,transparent);box-shadow:var(--ann-shadow-md)}`;
