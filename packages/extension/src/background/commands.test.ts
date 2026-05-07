import { describe, expect, it, vi } from 'vitest';

import { createMockBrowser } from '../../tests/fixtures/mock-browser.js';
import { installCommandHandlers } from './commands.js';

describe('background commands', () => {
  it.each([
    ['create-annotation', { type: 'command.create-annotation', source: 'shortcut', tabId: 7 }],
    ['undo', { type: 'command.undo', tabId: 7 }],
    ['redo', { type: 'command.redo', tabId: 7 }],
  ] as const)('dispatches %s to the active tab', async (command, event) => {
    /** @requirement FR-129 NFR-036 */
    const api = createMockBrowser();
    api.setTabs([{ id: 7 }]);
    installCommandHandlers(api);

    await api.dispatchCommand(command);

    expect(api.tabs.query).toHaveBeenCalledWith({ active: true, currentWindow: true });
    expect(api.tabs.sendMessage).toHaveBeenCalledWith(7, event);
  });

  it('runs history engine for undo and redo shortcuts', async () => {
    /** @requirement FR-123 FR-124 */
    const api = createMockBrowser();
    api.setTabs([{ id: 7 }]);
    const historyEngine = {
      undo: vi.fn(async () => ({ outcome: { ok: true as const, affectedIds: [] } })),
      redo: vi.fn(async () => ({ outcome: { ok: true as const, affectedIds: [] } })),
    };
    installCommandHandlers(api, historyEngine);

    await api.dispatchCommand('undo');
    await api.dispatchCommand('redo');

    expect(historyEngine.undo).toHaveBeenCalledTimes(1);
    expect(historyEngine.redo).toHaveBeenCalledTimes(1);
  });

  it('opens Chrome sidePanel for toggle-sidepanel', async () => {
    /** @requirement NFR-063 */
    const api = createMockBrowser();
    api.setTabs([{ id: 7, windowId: 3 }]);
    installCommandHandlers(api);

    await api.dispatchCommand('toggle-sidepanel');

    expect(api.sidePanel.open).toHaveBeenCalledWith({ tabId: 7, windowId: 3 });
    expect(api.tabs.sendMessage).toHaveBeenCalledWith(7, {
      type: 'command.toggle-sidepanel',
      tabId: 7,
    });
  });

  it('falls back to Firefox sidebarAction for toggle-sidepanel', async () => {
    /** @requirement NFR-063 */
    const { sidePanel: _sidePanel, ...api } = createMockBrowser();
    api.setTabs([{ id: 7 }]);
    installCommandHandlers(api);

    await api.dispatchCommand('toggle-sidepanel');

    expect(api.sidebarAction.toggle).toHaveBeenCalledTimes(1);
  });

  it('ignores unknown commands and active tabs without IDs', async () => {
    /** @requirement NFR-036 */
    const api = createMockBrowser();
    api.setTabs([{}]);
    installCommandHandlers(api);

    await api.dispatchCommand('unknown');
    await api.dispatchCommand('undo');

    expect(api.tabs.sendMessage).not.toHaveBeenCalled();
  });
});
