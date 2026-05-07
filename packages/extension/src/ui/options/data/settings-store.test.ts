import { describe, expect, it, vi } from 'vitest';
import type { BackgroundResponse } from '@shared/index.js';
import {
  SettingsStore,
  defaultSettings,
  validateSettings,
  type BackgroundRequestInput,
  type SettingsStorageArea,
} from './settings-store.js';

const createArea = (
  seed: Record<string, unknown> = {},
): SettingsStorageArea & {
  readonly data: Map<string, unknown>;
  readonly setCalls: Record<string, unknown>[];
} => {
  const data = new Map(Object.entries(seed));
  const setCalls: Record<string, unknown>[] = [];
  return {
    data,
    setCalls,
    get: vi.fn(async (key: string) => ({ [key]: data.get(key) })),
    set: vi.fn(async (items: Record<string, unknown>) => {
      setCalls.push(items);
      for (const [key, value] of Object.entries(items)) data.set(key, value);
    }),
  };
};

const createClient = () => ({
  send: vi.fn(async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
    if (request.type === 'webdav.test')
      return { type: 'webdav.test', requestId: 'r', ok: true, latencyMs: 9 };
    if (request.type === 'data.clearAll')
      return {
        type: 'data.clearAll',
        requestId: 'r',
        deleted: { annotations: 3, documents: 2, settings: 1 },
      };
    return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
  }),
});

describe('SettingsStore', () => {
  it('loads defaults when storage is empty', async () => {
    const store = new SettingsStore(createClient(), { storage: { sync: createArea() } });
    await store.actions.load();
    expect(store.state.settings).toEqual(defaultSettings());
    expect(store.state.isLoaded).toBe(true);
  });

  it('persists and rehydrates settings', async () => {
    const area = createArea();
    const store = new SettingsStore(createClient(), { storage: { sync: area } });
    store.actions.setTheme('dark');
    await store.actions.save();
    const rehydrated = new SettingsStore(createClient(), { storage: { sync: area } });
    await rehydrated.actions.load();
    expect(rehydrated.state.settings.theme).toBe('dark');
    expect(area.setCalls).toHaveLength(1);
  });

  it('partial WebDAV updates merge without dropping existing fields', () => {
    const store = new SettingsStore(createClient());
    store.actions.setWebdav({ url: 'https://dav.example', username: 'david' });
    store.actions.setWebdav({ syncOnChange: false });
    expect(store.state.settings.webdav.url).toBe('https://dav.example');
    expect(store.state.settings.webdav.syncOnChange).toBe(false);
  });

  it('validator rejects invalid URL', () => {
    const settings = {
      ...defaultSettings(),
      webdav: { ...defaultSettings().webdav, url: 'not a url' },
    };
    expect(validateSettings(settings)).toContain('WebDAV URL must be a valid URL.');
    expect(validateSettings(defaultSettings())).toHaveLength(0);
  });

  it('validator rejects out-of-range intervals', () => {
    const low = { ...defaultSettings(), sync: { intervalMinutes: 0 } };
    const high = { ...defaultSettings(), sync: { intervalMinutes: 1441 } };
    expect(validateSettings(low)[0]).toContain('Sync interval');
    expect(validateSettings(high)[0]).toContain('Sync interval');
  });

  it('validator rejects unsupported themes from parsed storage', async () => {
    const area = createArea({
      'annotaur:settings': {
        theme: 'sepia',
        webdav: {},
        privacy: {},
        sync: { intervalMinutes: 15 },
      },
    });
    const store = new SettingsStore(createClient(), { storage: { sync: area } });
    await store.actions.load();
    expect(store.state.settings.theme).toBe('system');
    expect(store.state.errors).toHaveLength(0);
  });

  it('validator requires password when username is present', () => {
    const settings = {
      ...defaultSettings(),
      webdav: { ...defaultSettings().webdav, username: 'david' },
    };
    expect(validateSettings(settings)).toContain('Password is required when username is provided.');
    expect(settings.webdav.username).toBe('david');
  });

  it('setTheme and setSyncInterval update state and validation', () => {
    const store = new SettingsStore(createClient());
    store.actions.setTheme('light');
    store.actions.setSyncInterval(30);
    expect(store.state.settings.theme).toBe('light');
    expect(store.state.settings.sync.intervalMinutes).toBe(30);
  });

  it('setTelemetry emits a state change', () => {
    const store = new SettingsStore(createClient());
    const listener = vi.fn();
    store.subscribe(listener);
    store.actions.setTelemetry(true);
    expect(store.state.settings.privacy.telemetryOptIn).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('testWebdavConnection forwards credentials', async () => {
    const client = createClient();
    const store = new SettingsStore(client);
    store.actions.setWebdav({ url: 'https://dav.example', username: 'david', password: 'secret' });
    const result = await store.actions.testWebdavConnection();
    expect(result.latencyMs).toBe(9);
    expect(client.send).toHaveBeenCalledWith({
      type: 'webdav.test',
      credentials: { url: 'https://dav.example', username: 'david', password: 'secret' },
    });
  });

  it('clearAllData only runs when the caller invokes it', async () => {
    const client = createClient();
    const store = new SettingsStore(client);
    store.actions.setWebdav({ url: 'https://dav.example' });
    expect(client.send).not.toHaveBeenCalledWith({ type: 'data.clearAll' });
    const deleted = await store.actions.clearAllData();
    expect(deleted.annotations).toBe(3);
  });

  it('unsubscribe prevents listener notifications', () => {
    const store = new SettingsStore(createClient());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.actions.setTheme('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.state.settings.theme).toBe('dark');
  });

  it('save refuses invalid settings and does not persist', async () => {
    const area = createArea();
    const store = new SettingsStore(createClient(), { storage: { sync: area } });
    store.actions.setSyncInterval(2000);
    await expect(store.actions.save()).resolves.toBe(false);
    expect(area.setCalls).toHaveLength(0);
  });

  it('falls back to local storage when sync storage is unavailable', async () => {
    const local = createArea();
    const store = new SettingsStore(createClient(), { storage: { local } });
    store.actions.setTheme('dark');
    await store.actions.save();
    expect(local.data.has('annotaur:settings')).toBe(true);
    expect(store.state.isSaving).toBe(false);
  });
});
