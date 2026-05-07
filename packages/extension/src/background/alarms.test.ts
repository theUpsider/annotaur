import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser } from '../../tests/fixtures/mock-browser.js';

const broadcastBackgroundEvent = vi.fn(async () => undefined);
vi.mock('@/messaging/server.js', () => ({ broadcastBackgroundEvent }));

afterEach(() => broadcastBackgroundEvent.mockClear());

describe('background alarms', () => {
  it('broadcasts sync.tick for the sync alarm', async () => {
    /** @requirement FR-132 */
    const { installAlarmHandlers } = await import('./alarms.js');
    const api = createMockBrowser();
    installAlarmHandlers(api);

    await api.dispatchAlarm({ name: 'annotaur.sync.tick', scheduledTime: Date.now() });

    expect(broadcastBackgroundEvent).toHaveBeenCalledWith({ type: 'sync.tick' });
  });

  it('ignores unrelated alarms', async () => {
    /** @requirement FR-132 */
    const { installAlarmHandlers } = await import('./alarms.js');
    const api = createMockBrowser();
    installAlarmHandlers(api);

    await api.dispatchAlarm({ name: 'other', scheduledTime: Date.now() });

    expect(broadcastBackgroundEvent).not.toHaveBeenCalled();
  });
});
