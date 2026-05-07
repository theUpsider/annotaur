import { describe, expect, it } from 'vitest';

import { createMockBrowser } from '../../tests/fixtures/mock-browser.js';
import { contextMenuIds, installContextMenu } from './context-menu.js';

describe('background context menu', () => {
  it('creates root and selection menu items on install', async () => {
    /** @requirement FR-123 */
    const api = createMockBrowser();
    installContextMenu(api);

    await api.dispatchInstalled();

    expect(api.contextMenus.removeAll).toHaveBeenCalledTimes(1);
    expect(api.contextMenus.create).toHaveBeenCalledWith({
      id: contextMenuIds.ROOT_MENU_ID,
      title: 'Annotaur',
      contexts: ['selection'],
    });
    expect(api.contextMenus.create).toHaveBeenCalledWith({
      id: contextMenuIds.ANNOTATE_SELECTION_MENU_ID,
      parentId: contextMenuIds.ROOT_MENU_ID,
      title: 'Annotate selection',
      contexts: ['selection'],
    });
  });

  it('dispatches create annotation from selection clicks', async () => {
    /** @requirement FR-123 */
    const api = createMockBrowser();
    installContextMenu(api);

    await api.dispatchContextMenuClick(
      { menuItemId: contextMenuIds.ANNOTATE_SELECTION_MENU_ID, editable: false, modifiers: [] },
      { id: 9 },
    );

    expect(api.tabs.sendMessage).toHaveBeenCalledWith(9, {
      type: 'command.create-annotation',
      source: 'context-menu',
      tabId: 9,
    });
  });

  it('ignores unrelated menu clicks', async () => {
    /** @requirement FR-123 */
    const api = createMockBrowser();
    installContextMenu(api);

    await api.dispatchContextMenuClick({ menuItemId: 'other', editable: false, modifiers: [] });

    expect(api.tabs.sendMessage).not.toHaveBeenCalled();
  });
});
