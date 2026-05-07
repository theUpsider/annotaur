// @requirement FR-017 A11Y-006

import { describe, expect, it, vi } from 'vitest';
import type { BackgroundEvent, BackgroundResponse } from '@shared/index.js';

import {
  AnnotationsStore,
  type BackgroundRequestInput,
  type MessagingClientLike,
} from '../data/annotations-store.js';
import type { ShortcutHelpDialog } from './shortcut-help-dialog.js';
import { makeAnnotations, makeDocuments } from '../__fixtures__/sidepanel-fixtures.js';
import { registerPanelShortcuts } from './keyboard-shortcuts.js';
import './shortcut-help-dialog.js';

describe('panel keyboard shortcuts', () => {
  it('focuses search on Cmd/Ctrl+F', async () => {
    /** @requirement FR-017 */
    const { root, focusSearch } = await setup();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }));
    expect(focusSearch).toHaveBeenCalled();
  });
  it('toggles filters on Cmd/Ctrl+Shift+F', async () => {
    /** @requirement FR-017 */
    const { root, toggleFilters } = await setup();
    root.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, shiftKey: true, bubbles: true }),
    );
    expect(toggleFilters).toHaveBeenCalled();
  });
  it('opens help on question mark', async () => {
    /** @requirement FR-017 */
    const { root, openHelp } = await setup();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    expect(openHelp).toHaveBeenCalled();
  });
  it('selects all visible annotations on Ctrl+A', async () => {
    /** @requirement FR-013 FR-017 */
    const { root, store } = await setup();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }));
    expect(store.state.selection.size).toBe(50);
  });
  it('clears selection on Escape', async () => {
    /** @requirement FR-017 */
    const { root, store } = await setup();
    store.actions.selectAll(store.getVisibleIds().slice(0, 4));
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(store.state.selection.size).toBe(0);
  });
  it('renders shortcut help dialog table and closes', () => {
    /** @requirement A11Y-006 */
    const help = document.createElement('sp-shortcut-help-dialog') as ShortcutHelpDialog;
    document.body.append(help);
    help.open();
    expect(help.shadowRoot!.querySelectorAll('tr')).toHaveLength(9);
    help.shadowRoot!.querySelector('.close')!.dispatchEvent(new MouseEvent('click'));
    expect(help.shadowRoot!.querySelector('ann-dialog')!.hasAttribute('open')).toBe(false);
  });
});

const setup = async () => {
  const store = new AnnotationsStore(new FakeClient());
  await store.actions.refresh();
  const root = document.createElement('main');
  document.body.append(root);
  const focusSearch = vi.fn();
  const toggleFilters = vi.fn();
  const openHelp = vi.fn();
  registerPanelShortcuts({ root, store, focusSearch, toggleFilters, openHelp });
  return { root, store, focusSearch, toggleFilters, openHelp };
};
class FakeClient implements MessagingClientLike {
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    if (request.type === 'annotations.list')
      return { type: 'annotations.list', requestId: 'r', annotations: makeAnnotations() };
    return { type: 'documents.list', requestId: 'r', documents: makeDocuments() };
  }
  subscribe(_listener: (event: BackgroundEvent) => void): () => void {
    return () => undefined;
  }
}
