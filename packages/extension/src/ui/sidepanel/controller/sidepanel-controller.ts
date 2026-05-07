// @requirement FR-010 FR-012 FR-013 FR-015 FR-016 FR-017 UX-001 A11Y-001

import { mountShell, type ShellHandle } from '@/ui/shell/index.js';

import type { AnnotationsStore } from '../data/annotations-store.js';
import type { ConflictsStore } from '../stores/conflicts-store.js';
import '../components/sp-toolbar.js';
import '../components/sp-filters.js';
import '../components/sp-annotation-list.js';
import '../components/sp-bulk-actions-bar.js';
import '../components/sp-status-bar.js';
import '../components/sp-conflict-review.js';
import type { SpAnnotationList } from '../components/sp-annotation-list.js';
import type { SpBulkActionsBar } from '../components/sp-bulk-actions-bar.js';
import type { SpFilters } from '../components/sp-filters.js';
import type { SpStatusBar } from '../components/sp-status-bar.js';
import type { SpConflictReview } from '../components/sp-conflict-review.js';
import type { SpToolbar } from '../components/sp-toolbar.js';
import './shortcut-help-dialog.js';
import type { ShortcutHelpDialog } from './shortcut-help-dialog.js';
import { registerPanelShortcuts } from './keyboard-shortcuts.js';

export interface SidePanelHandle {
  readonly shell: ShellHandle;
  readonly root: HTMLElement;
  dispose(): void;
}

export const mountSidePanel = (
  container: HTMLElement,
  store: AnnotationsStore,
  conflictsStore?: ConflictsStore,
): SidePanelHandle => {
  const shell = mountShell({ container, rootId: 'annotaur-sidepanel-root' });
  shell.root.classList.add('annotaur-sidepanel');
  shell.root.innerHTML = `<style>${styles()}</style><sp-toolbar></sp-toolbar><sp-filters></sp-filters><section class="list-shell"><sp-annotation-list></sp-annotation-list></section><sp-bulk-actions-bar></sp-bulk-actions-bar><sp-status-bar></sp-status-bar><sp-conflict-review></sp-conflict-review><sp-shortcut-help-dialog></sp-shortcut-help-dialog>`;
  const toolbar = shell.root.querySelector<SpToolbar>('sp-toolbar');
  const filters = shell.root.querySelector<SpFilters>('sp-filters');
  const list = shell.root.querySelector<SpAnnotationList>('sp-annotation-list');
  const bulk = shell.root.querySelector<SpBulkActionsBar>('sp-bulk-actions-bar');
  const status = shell.root.querySelector<SpStatusBar>('sp-status-bar');
  const conflictReview = shell.root.querySelector<SpConflictReview>('sp-conflict-review');
  const help = shell.root.querySelector<ShortcutHelpDialog>('sp-shortcut-help-dialog');
  if (toolbar !== null) {
    toolbar.store = store;
    toolbar.themeController = shell.themeController;
  }
  if (filters !== null) filters.store = store;
  if (list !== null) list.store = store;
  if (bulk !== null) bulk.store = store;
  if (status !== null) {
    status.store = store;
    status.conflictsStore = conflictsStore ?? null;
  }
  if (conflictReview !== null) conflictReview.store = conflictsStore ?? null;
  shell.root.addEventListener('sp-conflicts-review', () => void conflictReview?.open());
  const unregisterShortcuts = registerPanelShortcuts({
    root: shell.root,
    store,
    focusSearch: () => toolbar?.focusSearch(),
    toggleFilters: () => filters?.toggle(),
    openHelp: () => help?.open(),
  });
  void store.actions.refresh();
  return {
    shell,
    root: shell.root,
    dispose() {
      unregisterShortcuts();
      store.dispose();
      conflictsStore?.dispose();
      shell.dispose();
    },
  };
};

const styles = (): string =>
  `.annotaur-sidepanel{min-height:100vh;display:grid;grid-template-rows:auto auto minmax(0,1fr) auto auto;background:radial-gradient(circle at 20% -10%,color-mix(in srgb,var(--ann-color-primary) 14%,transparent),transparent 34%),var(--ann-color-bg);font-family:var(--ann-font-family);color:var(--ann-color-text)}.list-shell{min-height:0;overflow:hidden}`;
