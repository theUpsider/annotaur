import type { BackgroundEvent } from '@shared/index.js';

import type { BrowserApi } from './browser-api.js';
import type { HistoryEngine } from '@/history/index.js';

type CommandName = 'create-annotation' | 'toggle-sidepanel' | 'undo' | 'redo';
type ShortcutCommandName = Exclude<CommandName, 'toggle-sidepanel'>;

const commandEvents: Record<ShortcutCommandName, BackgroundEvent> = {
  'create-annotation': { type: 'command.create-annotation', source: 'shortcut' },
  undo: { type: 'command.undo' },
  redo: { type: 'command.redo' },
};

export const installCommandHandlers = (
  api: BrowserApi,
  historyEngine?: Pick<HistoryEngine, 'undo' | 'redo'>,
): void => {
  api.commands.onCommand.addListener(async (command) => {
    if (!isCommandName(command)) {
      return;
    }

    const activeTab = await getActiveTab(api);
    if (command === 'toggle-sidepanel') {
      await toggleSidePanel(api, activeTab);
      await dispatchToTab(
        api,
        activeTab?.id,
        withTabId({ type: 'command.toggle-sidepanel' }, activeTab?.id),
      );
      return;
    }

    if (command === 'undo') {
      await historyEngine?.undo();
    } else if (command === 'redo') {
      await historyEngine?.redo();
    }
    const event = commandEvents[command];
    await dispatchToTab(api, activeTab?.id, withTabId(event, activeTab?.id));
  });
};

export const getActiveTab = async (api: Pick<BrowserApi, 'tabs'>) => {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab;
};

export const dispatchToTab = async (
  api: Pick<BrowserApi, 'tabs'>,
  tabId: number | undefined,
  event: BackgroundEvent,
): Promise<void> => {
  if (tabId === undefined) {
    return;
  }
  await api.tabs.sendMessage(tabId, event);
};

const toggleSidePanel = async (
  api: BrowserApi,
  tab: Awaited<ReturnType<typeof getActiveTab>>,
): Promise<void> => {
  if (api.sidePanel !== undefined) {
    await api.sidePanel.open({
      ...(tab?.id === undefined ? {} : { tabId: tab.id }),
      ...(tab?.windowId === undefined ? {} : { windowId: tab.windowId }),
    });
    return;
  }
  await api.sidebarAction?.toggle();
};

const isCommandName = (command: string): command is CommandName =>
  command === 'create-annotation' ||
  command === 'toggle-sidepanel' ||
  command === 'undo' ||
  command === 'redo';

const withTabId = (event: BackgroundEvent, tabId: number | undefined): BackgroundEvent =>
  tabId === undefined ? event : ({ ...event, tabId } as BackgroundEvent);
