import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../../tests/fixtures/mock-browser.js';
import { annotation } from '../../../tests/fixtures/messages.js';

let mockBrowser: MockBrowser;

const loadBus = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  return import('./background-event-bus.js');
};

afterEach(() => {
  vi.doUnmock('webextension-polyfill');
});

describe('RuntimeBackgroundEventBus', () => {
  it('dispatches matching background events and unsubscribes handlers', async () => {
    const { RuntimeBackgroundEventBus } = await loadBus();
    const bus = new RuntimeBackgroundEventBus();
    const created = vi.fn();
    const deleted = vi.fn();
    const unsubscribe = bus.on('annotation.created', created);
    bus.on('annotation.deleted', deleted);

    await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:event',
      payload: { type: 'annotation.created', annotation },
    });
    unsubscribe();
    await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:event',
      payload: { type: 'annotation.created', annotation },
    });

    expect(created).toHaveBeenCalledTimes(1);
    expect(deleted).not.toHaveBeenCalled();
  });

  it('disposes runtime subscription and registered handlers', async () => {
    const { RuntimeBackgroundEventBus } = await loadBus();
    const bus = new RuntimeBackgroundEventBus();
    const handler = vi.fn();
    bus.on('annotation.created', handler);

    bus.dispose();
    await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:event',
      payload: { type: 'annotation.created', annotation },
    });

    expect(handler).not.toHaveBeenCalled();
    expect(mockBrowser.runtime.onMessage.removeListener).toHaveBeenCalledTimes(1);
  });
});
