import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser, type MockBrowser } from '../../tests/fixtures/mock-browser.js';
import { resetDatabase } from '../../tests/unit/storage/helpers.js';

let mockBrowser: MockBrowser;

const loadBootstrap = async () => {
  vi.resetModules();
  mockBrowser = createMockBrowser();
  vi.doMock('webextension-polyfill', () => ({ default: mockBrowser }));
  return import('./bootstrap.js');
};

describe('background bootstrap', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.stubGlobal('crypto', { randomUUID: () => '11111111-1111-4111-8111-111111111111' });
  });

  afterEach(async () => {
    const { resetBootstrapStateForTests } = await import('./bootstrap.js');
    resetBootstrapStateForTests();
    vi.doUnmock('webextension-polyfill');
    await resetDatabase();
  });

  it('wires storage, messaging, service, lifecycle hooks, and annotation broadcasts', async () => {
    /** @requirement FR-020 FR-023 FR-034 FR-123 FR-132 */
    const { bootstrap, getBootstrapState } = await loadBootstrap();
    await bootstrap(mockBrowser);

    const response = await mockBrowser.dispatchRuntimeMessage({
      kind: 'annotaur:request',
      requestId: 'wire-create',
      payload: {
        type: 'annotations.create',
        requestId: 'caller-create',
        input: {
          documentId: 'doc_bootstrap',
          url: 'https://example.com/bootstrap',
          title: 'Bootstrap',
          selectedText: 'annotated text',
          anchors: [{ kind: 'text-quote', exact: 'annotated text', prefix: '', suffix: '' }],
        },
      },
    });

    expect(getBootstrapState().bootstrapped).toBe(true);
    expect(response).toMatchObject({
      kind: 'annotaur:response',
      requestId: 'wire-create',
      ok: true,
      payload: { type: 'annotations.create' },
    });
    expect(mockBrowser.alarms.create).toHaveBeenCalledWith('annotaur.sync.tick', {
      periodInMinutes: 5,
    });
    await vi.waitFor(() => expect(hasAnnotationCreatedBroadcast()).toBe(true));
  });
});

const hasAnnotationCreatedBroadcast = (): boolean =>
  mockBrowser.runtime.sendMessage.mock.calls.some(([message]) => {
    if (typeof message !== 'object' || message === null || !('kind' in message)) {
      return false;
    }
    const wireMessage = message as { readonly kind: unknown; readonly payload?: unknown };
    if (wireMessage.kind !== 'annotaur:event') {
      return false;
    }
    const payload = wireMessage.payload;
    return (
      typeof payload === 'object' &&
      payload !== null &&
      'type' in payload &&
      payload.type === 'annotation.created'
    );
  });
