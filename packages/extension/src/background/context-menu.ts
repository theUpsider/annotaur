import type { BackgroundEvent } from '@shared/index.js';

import type { BrowserApi } from './browser-api.js';
import { dispatchToTab } from './commands.js';

const ROOT_MENU_ID = 'annotaur.root';
const ANNOTATE_SELECTION_MENU_ID = 'annotaur.annotate-selection';

export const installContextMenu = (
  api: Pick<BrowserApi, 'runtime' | 'contextMenus' | 'tabs'>,
): void => {
  api.runtime.onInstalled.addListener(async () => {
    await api.contextMenus.removeAll();
    await api.contextMenus.create({ id: ROOT_MENU_ID, title: 'Annotaur', contexts: ['selection'] });
    await api.contextMenus.create({
      id: ANNOTATE_SELECTION_MENU_ID,
      parentId: ROOT_MENU_ID,
      title: 'Annotate selection',
      contexts: ['selection'],
    });
  });

  api.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== ANNOTATE_SELECTION_MENU_ID) {
      return;
    }
    const tabId = tab?.id;
    const event: BackgroundEvent = {
      type: 'command.create-annotation',
      source: 'context-menu',
      ...(tabId === undefined ? {} : { tabId }),
    };
    await dispatchToTab(api, tabId, event);
  });
};

export const contextMenuIds = { ROOT_MENU_ID, ANNOTATE_SELECTION_MENU_ID } as const;
