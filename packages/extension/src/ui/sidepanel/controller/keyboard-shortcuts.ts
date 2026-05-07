// @requirement FR-017 A11Y-006

import type { AnnotationsStore } from '../data/annotations-store.js';

export interface PanelShortcutTargets {
  readonly root: HTMLElement;
  readonly store: AnnotationsStore;
  readonly focusSearch: () => void;
  readonly toggleFilters: () => void;
  readonly openHelp: () => void;
}

export const registerPanelShortcuts = (targets: PanelShortcutTargets): (() => void) => {
  const listener = (event: KeyboardEvent): void => {
    if (isEditable(event.target)) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && event.shiftKey) {
      event.preventDefault();
      targets.toggleFilters();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      targets.focusSearch();
      return;
    }
    if (event.key === '?') {
      event.preventDefault();
      targets.openHelp();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      targets.store.actions.selectAll(targets.store.getVisibleIds());
      return;
    }
    if (event.key === 'Escape') targets.store.actions.clearSelection();
  };
  targets.root.addEventListener('keydown', listener);
  return () => targets.root.removeEventListener('keydown', listener);
};

const isEditable = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  const tagName = target.tagName.toLowerCase();
  if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') return true;
  return target.closest('input,textarea,select,[contenteditable="true"]') !== null;
};
