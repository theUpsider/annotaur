import { describe, expect, it, vi } from 'vitest';

import { createMockBrowser } from '../../tests/fixtures/mock-browser.js';
import {
  DEFAULT_SYNC_INTERVAL_MINUTES,
  registerAlarms,
  seedDefaults,
  installLifecycleHooks,
} from './lifecycle.js';

const createMeta = () => ({
  syncInterval: null as number | null,
  color: null as 'yellow' | null,
  getSyncIntervalMinutes: vi.fn(async () => createMetaStore.syncInterval),
  setSyncIntervalMinutes: vi.fn(async (minutes: number) => {
    createMetaStore.syncInterval = minutes;
  }),
  getDefaultColor: vi.fn(async () => createMetaStore.color),
  setDefaultColor: vi.fn(async (color: 'yellow') => {
    createMetaStore.color = color;
  }),
});

let createMetaStore = { syncInterval: null as number | null, color: null as 'yellow' | null };

describe('background lifecycle', () => {
  it('seeds first-run defaults idempotently', async () => {
    /** @requirement FR-020 */
    createMetaStore = { syncInterval: null, color: null };
    const meta = createMeta();

    await seedDefaults(meta);
    await seedDefaults(meta);

    expect(createMetaStore.syncInterval).toBe(DEFAULT_SYNC_INTERVAL_MINUTES);
    expect(createMetaStore.color).toBe('yellow');
    expect(meta.setSyncIntervalMinutes).toHaveBeenCalledTimes(1);
    expect(meta.setDefaultColor).toHaveBeenCalledTimes(1);
  });

  it('recreates the sync alarm with configured interval', async () => {
    /** @requirement FR-132 */
    const api = createMockBrowser();
    await registerAlarms(api, { getSyncIntervalMinutes: async () => 10 });

    expect(api.alarms.clear).toHaveBeenCalledWith('annotaur.sync.tick');
    expect(api.alarms.create).toHaveBeenCalledWith('annotaur.sync.tick', { periodInMinutes: 10 });
  });

  it('installs startup and installed hooks', async () => {
    /** @requirement FR-020 FR-132 */
    createMetaStore = { syncInterval: null, color: null };
    const api = createMockBrowser();
    const meta = createMeta();
    installLifecycleHooks(api, { metaRepo: meta });

    await api.dispatchInstalled();
    await api.dispatchStartup();

    expect(api.runtime.onInstalled.addListener).toHaveBeenCalledTimes(1);
    expect(api.runtime.onStartup.addListener).toHaveBeenCalledTimes(1);
    expect(api.alarms.create).toHaveBeenCalledTimes(2);
  });
});
