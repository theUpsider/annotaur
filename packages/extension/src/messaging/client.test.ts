import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../tests/fixtures/mock-browser.js';
import { annotation, fixedDocumentId, responseFor } from '../../tests/fixtures/messages.js';

let mockBrowser: MockBrowser;

const loadClient = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  return import('./client.js');
};

afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock('webextension-polyfill');
});

describe('messaging client', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'generated-request-id' });
  });

  it('sends a background request and resolves typed ok responses', async () => {
    /** @requirement FR-023 FR-034 FR-132 */
    const { sendBackgroundRequest } = await loadClient();
    mockBrowser.runtime.sendMessage.mockResolvedValueOnce({
      kind: 'annotaur:response',
      requestId: 'generated-request-id',
      ok: true,
      payload: responseFor('annotations.list', 'generated-request-id'),
    });

    const response = await sendBackgroundRequest({
      type: 'annotations.list',
      requestId: 'caller-id',
      documentId: fixedDocumentId,
    });

    expect(response.annotations).toEqual([annotation]);
    expect(mockBrowser.runtime.sendMessage).toHaveBeenCalledWith({
      kind: 'annotaur:request',
      requestId: 'generated-request-id',
      payload: {
        type: 'annotations.list',
        requestId: 'generated-request-id',
        documentId: fixedDocumentId,
      },
    });
  });

  it('throws rehydrated MessagingError when background returns !ok', async () => {
    /** @requirement FR-133 */
    const { sendBackgroundRequest } = await loadClient();
    mockBrowser.runtime.sendMessage.mockResolvedValueOnce({
      kind: 'annotaur:response',
      requestId: 'generated-request-id',
      ok: false,
      error: { name: 'MessagingError', message: 'No handler', code: 'messaging/unknown-type' },
    });

    await expect(
      sendBackgroundRequest({ type: 'tags.list', requestId: 'caller-id' }),
    ).rejects.toMatchObject({
      code: 'messaging/unknown-type',
      message: 'No handler',
    });
  });

  it('throws MessagingError on invalid responses', async () => {
    /** @requirement NFR-001 */
    const { sendBackgroundRequest } = await loadClient();
    mockBrowser.runtime.sendMessage.mockResolvedValueOnce({
      kind: 'annotaur:response',
      requestId: 'different',
      ok: true,
      payload: {},
    });

    await expect(
      sendBackgroundRequest({ type: 'tags.list', requestId: 'caller-id' }),
    ).rejects.toMatchObject({
      code: 'messaging/invalid-response',
    });
  });

  it('times out background requests with configurable timeout', async () => {
    /** @requirement NFR-001 */
    vi.useFakeTimers();
    const { sendBackgroundRequest } = await loadClient();
    mockBrowser.runtime.sendMessage.mockReturnValueOnce(new Promise(() => undefined));

    const promise = sendBackgroundRequest(
      { type: 'tags.list', requestId: 'caller-id' },
      { timeoutMs: 25 },
    );
    const expectation = expect(promise).rejects.toMatchObject({ code: 'messaging/timeout' });
    await vi.advanceTimersByTimeAsync(25);

    await expectation;
  });

  it('subscribes to background WireEvent messages', async () => {
    /** @requirement FR-043 FR-065 FR-066 */
    const { subscribeBackgroundEvents } = await loadClient();
    const handler = vi.fn();

    subscribeBackgroundEvents(handler);
    await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:event',
      payload: { type: 'annotation.created', annotation },
    });

    expect(handler).toHaveBeenCalledWith({ type: 'annotation.created', annotation });
  });

  it('ignores non-event messages and stops after unsubscribe', async () => {
    /** @requirement FR-043 NFR-001 */
    const { subscribeBackgroundEvents } = await loadClient();
    const handler = vi.fn();

    const unsubscribe = subscribeBackgroundEvents(handler);
    await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:request',
      requestId: 'wire-1',
      payload: { type: 'tags.list', requestId: 'req-1' },
    });
    unsubscribe();
    await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:event',
      payload: { type: 'annotation.created', annotation },
    });

    expect(handler).not.toHaveBeenCalled();
    expect(mockBrowser.runtime.onMessage.removeListener).toHaveBeenCalledTimes(1);
  });
});
