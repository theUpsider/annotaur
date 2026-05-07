export * from './ann-icon.js';
export * from './ann-button.js';
export * from './ann-input.js';
export * from './ann-textarea.js';
export * from './ann-checkbox.js';
export * from './ann-radio.js';
export * from './ann-select.js';
export * from './ann-color-chip.js';
export * from './ann-search-bar.js';
export * from './ann-empty-state.js';
export * from './ann-toast.js';
export * from './ann-toast-host.js';
export * from './ann-dialog.js';
export * from './ann-tabs.js';
export * from './ann-list.js';

import { AnnButton } from './ann-button.js';
import { AnnCheckbox } from './ann-checkbox.js';
import { AnnColorChip } from './ann-color-chip.js';
import { AnnDialog } from './ann-dialog.js';
import { AnnEmptyState } from './ann-empty-state.js';
import { AnnIcon } from './ann-icon.js';
import { AnnInput } from './ann-input.js';
import { AnnList } from './ann-list.js';
import { AnnRadio } from './ann-radio.js';
import { AnnSearchBar } from './ann-search-bar.js';
import { AnnSelect } from './ann-select.js';
import { AnnTab, AnnTabs } from './ann-tabs.js';
import { AnnTextarea } from './ann-textarea.js';
import { AnnToast } from './ann-toast.js';
import { AnnToastHost } from './ann-toast-host.js';

const DEFINITIONS = [
  ['ann-icon', AnnIcon],
  ['ann-button', AnnButton],
  ['ann-input', AnnInput],
  ['ann-textarea', AnnTextarea],
  ['ann-checkbox', AnnCheckbox],
  ['ann-radio', AnnRadio],
  ['ann-select', AnnSelect],
  ['ann-color-chip', AnnColorChip],
  ['ann-search-bar', AnnSearchBar],
  ['ann-empty-state', AnnEmptyState],
  ['ann-toast', AnnToast],
  ['ann-toast-host', AnnToastHost],
  ['ann-dialog', AnnDialog],
  ['ann-tab', AnnTab],
  ['ann-tabs', AnnTabs],
  ['ann-list', AnnList],
] as const;

export function registerAllComponents(): void {
  for (const [tag, ctor] of DEFINITIONS) {
    if (customElements.get(tag) === undefined) {
      customElements.define(tag, ctor);
    }
  }
}
