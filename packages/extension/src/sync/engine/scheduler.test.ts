import { describe, expect, it, vi } from 'vitest';

import { SyncScheduler, SYNC_ENGINE_ALARM_NAME } from './scheduler.js';
import type { ExecuteResult } from './executor.js';

describe('sync scheduler', () => {
  it('start without config does not schedule', async () => {
    /** @requirement FR-058 */
    const h = harness({ url: '' });
    await h.scheduler.start();
    expect(h.alarms.create).not.toHaveBeenCalled();
  });

  it('start with config schedules periodic alarm', async () => {
    /** @requirement FR-058 */
    const h = harness();
    await h.scheduler.start();
    expect(h.alarms.create).toHaveBeenCalledWith(SYNC_ENGINE_ALARM_NAME, { periodInMinutes: 15 });
  });

  it('alarm fires runOnce', async () => {
    /** @requirement FR-058 */
    const h = harness();
    await h.scheduler.start();
    await h.listener?.({ name: SYNC_ENGINE_ALARM_NAME });
    await Promise.resolve();
    expect(h.runOnce).toHaveBeenCalledWith('alarm');
  });

  it('debounce coalesces five rapid changes into one run', async () => {
    /** @requirement FR-057 */
    const h = harness();
    await h.scheduler.start();
    await Promise.all(['1', '2', '3', '4', '5'].map((id) => h.scheduler.onLocalChange(id)));
    h.flushTimer();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.runOnce).toHaveBeenCalledTimes(1);
  });

  it('triggerNow during a run reruns once after completion', async () => {
    /** @requirement FR-060 */
    const runOnce = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise<ExecuteResult>((resolve) => setTimeout(() => resolve(okResult()), 0)),
      )
      .mockResolvedValue(okResult());
    const h = harness({}, runOnce);
    const first = h.scheduler.triggerNow('manual');
    void h.scheduler.triggerNow('manual-2');
    await first;
    await Promise.resolve();
    await vi.waitFor(() => expect(h.runOnce).toHaveBeenCalledTimes(2));
  });

  it('backoff schedule increments', async () => {
    /** @requirement FR-062 */
    const h = harness(
      {},
      vi.fn(async () => errorResult('network')),
    );
    await h.scheduler.triggerNow('manual');
    await h.scheduler.triggerNow('manual');
    expect(h.alarms.create).toHaveBeenNthCalledWith(1, SYNC_ENGINE_ALARM_NAME, {
      delayInMinutes: 1,
    });
    expect(h.alarms.create).toHaveBeenNthCalledWith(2, SYNC_ENGINE_ALARM_NAME, {
      delayInMinutes: 5,
    });
  });

  it('backoff resets on success', async () => {
    /** @requirement FR-062 */
    const runOnce = vi
      .fn()
      .mockResolvedValueOnce(errorResult('network'))
      .mockResolvedValueOnce(okResult())
      .mockResolvedValueOnce(errorResult('network'));
    const h = harness({}, runOnce);
    await h.scheduler.triggerNow('a');
    await h.scheduler.triggerNow('b');
    await h.scheduler.triggerNow('c');
    expect(h.alarms.create).toHaveBeenLastCalledWith(SYNC_ENGINE_ALARM_NAME, { delayInMinutes: 1 });
  });

  it('auth error pauses scheduler and emits descriptive event', async () => {
    /** @requirement FR-060 */
    const h = harness(
      {},
      vi.fn(async () => errorResult('auth')),
    );
    await h.scheduler.triggerNow('manual');
    await h.scheduler.triggerNow('again');
    expect(h.runOnce).toHaveBeenCalledTimes(1);
    expect(h.events.at(-1)).toMatchObject({ type: 'sync.statusChanged', state: 'error' });
  });

  it('syncOnChange false ignores local changes', async () => {
    /** @requirement FR-057 */
    const h = harness({ syncOnChange: false });
    await h.scheduler.onLocalChange('ann_1');
    h.flushTimer();
    expect(h.runOnce).not.toHaveBeenCalled();
  });

  it('emits running, success, and idle statuses', async () => {
    /** @requirement FR-059 */
    const h = harness();
    await h.scheduler.triggerNow('manual');
    expect(h.events.map((event) => event.state)).toEqual(['syncing', 'idle', 'idle']);
  });
});

const okResult = (): ExecuteResult => ({
  pushed: 0,
  pulled: 0,
  deletedRemote: 0,
  deletedLocal: 0,
  conflicts: [],
  errors: [],
});
const errorResult = (code: ExecuteResult['errors'][number]['code']): ExecuteResult => ({
  ...okResult(),
  errors: [{ resourceId: 'x', code, message: `${code} failed` }],
});

const harness = (
  settings: { readonly url?: string; readonly syncOnChange?: boolean } = {},
  runOnce = vi.fn(async () => okResult()),
) => {
  let timer: (() => void) | undefined;
  const events: Array<{ readonly type: string; readonly state: string; readonly error?: string }> =
    [];
  let listener: ((alarm: { readonly name: string }) => void | Promise<void>) | undefined;
  const alarms = {
    clear: vi.fn(async () => true),
    create: vi.fn(async () => undefined),
    onAlarm: {
      addListener: vi.fn((next: (alarm: { readonly name: string }) => void | Promise<void>) => {
        listener = next;
      }),
      removeListener: vi.fn(),
    },
  };
  const scheduler = new SyncScheduler({
    alarms,
    settings: {
      get: async () => ({
        webdav: {
          url: settings.url ?? 'https://dav.example',
          syncOnChange: settings.syncOnChange ?? true,
        },
        sync: { intervalMinutes: 15 },
      }),
    },
    runOnce,
    eventBus: {
      emit: (event) => {
        if (event.type === 'sync.statusChanged') events.push(event);
      },
    },
    setTimeout: (handler) => {
      timer = handler;
      return setTimeout(() => undefined, 0);
    },
    clearTimeout: () => {
      timer = undefined;
    },
  });
  return {
    scheduler,
    alarms,
    runOnce,
    events,
    get listener() {
      return listener;
    },
    flushTimer: () => timer?.(),
  };
};
