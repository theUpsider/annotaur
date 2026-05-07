// @requirement FR-018 FR-023 FR-025 NFR-003 A11Y-001

import { mountShell, type ShellHandle, type ThemeMode } from '@/ui/shell/index.js';
import type { PopupStore } from '../data/popup-store.js';
import '../components/index.js';
import type { PpHeader } from '../components/pp-header.js';
import type { PpStats } from '../components/pp-stats.js';
import type { PpQuickActions } from '../components/pp-quick-actions.js';
import type { PpRecentList } from '../components/pp-recent-list.js';
import type { PpFooter } from '../components/pp-footer.js';
import type { PpGlobalSearch } from '../components/pp-global-search.js';

export interface PopupHandle {
  readonly shell: ShellHandle;
  readonly root: HTMLElement;
  dispose(): void;
}

export const mountPopup = async (
  container: HTMLElement,
  store: PopupStore,
  loadTheme: () => Promise<ThemeMode | null> = () => Promise.resolve(null),
): Promise<PopupHandle> => {
  const theme = (await loadTheme()) ?? 'system';
  const shell = mountShell({ container, rootId: 'annotaur-popup-root', theme });
  shell.root.classList.add('annotaur-popup');
  // Decision: Chrome-style action popup uses fixed 360×480 bounds for predictable first paint.
  shell.root.innerHTML = `<style>${styles()}</style><pp-header></pp-header><main class="popup-view"></main><pp-footer></pp-footer>`;
  const header = shell.root.querySelector<PpHeader>('pp-header');
  const footer = shell.root.querySelector<PpFooter>('pp-footer');
  if (header !== null) header.store = store;
  if (footer !== null) footer.store = store;
  let activeView: 'home' | 'global-search' | null = null;
  const renderView = (): void => {
    const host = shell.root.querySelector<HTMLElement>('.popup-view');
    if (host === null || activeView === store.state.view) return;
    activeView = store.state.view;
    if (store.state.view === 'global-search') {
      host.innerHTML = `<pp-global-search></pp-global-search>`;
      const search = host.querySelector<PpGlobalSearch>('pp-global-search');
      if (search !== null) search.store = store;
      return;
    }
    host.innerHTML = `<pp-stats></pp-stats><pp-quick-actions></pp-quick-actions><pp-recent-list></pp-recent-list>`;
    const stats = host.querySelector<PpStats>('pp-stats');
    const actions = host.querySelector<PpQuickActions>('pp-quick-actions');
    const recent = host.querySelector<PpRecentList>('pp-recent-list');
    if (stats !== null) stats.store = store;
    if (actions !== null) actions.store = store;
    if (recent !== null) recent.store = store;
  };
  renderView();
  const unsubscribe = store.subscribe((state) => {
    shell.root.setAttribute('aria-busy', String(state.isLoading));
    renderView();
    if (state.error !== null) {
      shell.toastHost.show({ variant: 'error', message: state.error, priority: 'assertive' });
      shell.liveRegion.announce(state.error, 'assertive');
    }
  });
  shell.root.addEventListener('annotaur:toast', (event) => {
    const detail = (
      event as CustomEvent<{
        readonly message?: string;
        readonly variant?: 'info' | 'success' | 'warning' | 'error';
      }>
    ).detail;
    if (typeof detail.message === 'string') {
      shell.toastHost.show({ message: detail.message, variant: detail.variant ?? 'info' });
    }
  });
  void store.actions.refresh();
  return {
    shell,
    root: shell.root,
    dispose() {
      unsubscribe();
      store.dispose();
      shell.dispose();
    },
  };
};

const styles = (): string =>
  `.annotaur-popup{width:360px;height:480px;overflow:hidden;display:grid;grid-template-rows:auto minmax(0,1fr) auto;background:radial-gradient(circle at 96% -8%,color-mix(in srgb,var(--ann-color-primary) 20%,transparent),transparent 34%),linear-gradient(180deg,color-mix(in srgb,var(--ann-color-surface) 92%,var(--ann-color-primary)),var(--ann-color-bg));font-family:var(--ann-font-family);color:var(--ann-color-text)}.popup-view{min-height:0;display:grid;grid-template-rows:auto auto minmax(0,1fr);overflow:hidden}`;
