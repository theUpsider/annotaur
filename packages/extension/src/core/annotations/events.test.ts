// @requirement FR-043 FR-065 FR-066

import { describe, expect, it, vi } from 'vitest';

import type { BackgroundEvent } from '@shared/index.js';

describe('annotation event emitters', () => {
  it('BroadcastAnnotationEventEmitter shells out to messaging broadcastBackgroundEvent', async () => {
    const broadcastBackgroundEvent = vi
      .fn<(_: BackgroundEvent) => Promise<void>>()
      .mockResolvedValue();
    vi.resetModules();
    vi.doMock('@/messaging/server.js', () => ({ broadcastBackgroundEvent }));

    const { BroadcastAnnotationEventEmitter } = await import('./events.js');
    const event: BackgroundEvent = { type: 'sync.status', state: 'idle' };

    new BroadcastAnnotationEventEmitter().emit(event);
    await vi.waitFor(() => expect(broadcastBackgroundEvent).toHaveBeenCalledWith(event));

    vi.doUnmock('@/messaging/server.js');
  });
});
