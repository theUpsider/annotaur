import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../tests/fixtures/mock-browser.js';

let mockBrowser: MockBrowser;

const loadEntry = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.stubGlobal('crypto', { randomUUID: () => 'uuid' });
  mockBrowser.runtime.sendMessage.mockImplementation(async (message: unknown) => {
    if (
      typeof message === 'object' &&
      message !== null &&
      'requestId' in message &&
      'payload' in message
    ) {
      const requestId = message.requestId;
      const payload = message.payload;
      if (
        typeof requestId === 'string' &&
        typeof payload === 'object' &&
        payload !== null &&
        'type' in payload
      ) {
        if (payload.type === 'meta.get') {
          return {
            kind: 'annotaur:response',
            requestId,
            ok: true,
            payload: {
              type: 'meta.get',
              requestId,
              syncIntervalMinutes: 5,
              defaultColor: 'yellow',
              schemaVersion: 1,
              lastSyncedAt: null,
            },
          };
        }
        if (payload.type === 'annotations.list') {
          return {
            kind: 'annotaur:response',
            requestId,
            ok: true,
            payload: { type: 'annotations.list', requestId, annotations: [] },
          };
        }
      }
    }
    return undefined;
  });
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  return import('./entry.js');
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('webextension-polyfill');
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

describe('content entry', () => {
  it('imports and starts the default-wired controller in jsdom', async () => {
    document.body.innerHTML = '<p>Hello</p>';
    const { startAnnotaurContent } = await loadEntry();

    const controller = await startAnnotaurContent(document);

    expect(document.querySelector('annotaur-toolbar')).toBeInstanceOf(HTMLElement);
    controller.dispose();
  });
});
