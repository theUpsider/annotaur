import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../../tests/fixtures/mock-browser.js';
import { fixedAnnotationId } from '../../../tests/fixtures/messages.js';

let mockBrowser: MockBrowser;

const loadClient = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.stubGlobal('crypto', { randomUUID: () => 'uuid' });
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  return import('./messaging-client.js');
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('webextension-polyfill');
});

describe('ExtensionMessagingClient', () => {
  it('sends typed requests and relays content events through events.emit', async () => {
    const { ExtensionMessagingClient } = await loadClient();
    const client = new ExtensionMessagingClient();
    mockBrowser.runtime.sendMessage.mockResolvedValue({
      kind: 'annotaur:response',
      requestId: 'uuid',
      ok: true,
      payload: { type: 'ping', requestId: 'uuid', ok: true, version: 'test' },
    });

    await expect(client.request({ type: 'ping', requestId: 'caller' })).resolves.toMatchObject({
      ok: true,
    });

    mockBrowser.runtime.sendMessage.mockResolvedValueOnce({
      kind: 'annotaur:response',
      requestId: 'uuid',
      ok: true,
      payload: { type: 'events.emit', requestId: 'uuid', ok: true },
    });
    await client.emit({
      type: 'highlight.activated',
      id: fixedAnnotationId,
      clientX: 1,
      clientY: 2,
      targetRect: { x: 3, y: 4, width: 5, height: 6 },
    });

    expect(mockBrowser.runtime.sendMessage).toHaveBeenLastCalledWith({
      kind: 'annotaur:request',
      requestId: 'uuid',
      payload: {
        type: 'events.emit',
        requestId: 'uuid',
        event: {
          type: 'highlight.activated',
          id: fixedAnnotationId,
          clientX: 1,
          clientY: 2,
          targetRect: { x: 3, y: 4, width: 5, height: 6 },
        },
      },
    });
  });
});
