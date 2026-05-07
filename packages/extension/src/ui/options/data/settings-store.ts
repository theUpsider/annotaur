// @requirement FR-021 FR-032 FR-034 FR-036 FR-049 A11Y-001

import type { BackgroundRequest, BackgroundResponse } from '@shared/index.js';

export type ThemePreference = 'system' | 'light' | 'dark';
export interface AnnotaurSettings {
  readonly webdav: {
    readonly url: string;
    readonly username: string;
    readonly password: string;
    readonly syncOnChange: boolean;
    readonly lastSync?: number;
  };
  readonly theme: ThemePreference;
  readonly privacy: { readonly telemetryOptIn: boolean };
  readonly sync: { readonly intervalMinutes: number };
  readonly keyboardShortcuts: { readonly hint: 'display-only' };
}
export interface SettingsState {
  readonly settings: AnnotaurSettings;
  readonly errors: readonly string[];
  readonly isSaving: boolean;
  readonly isLoaded: boolean;
}
export type SettingsListener = (state: SettingsState) => void;
export type BackgroundRequestInput = BackgroundRequest extends infer Request
  ? Request extends BackgroundRequest
    ? Omit<Request, 'requestId'>
    : never
  : never;
export interface SettingsMessagingClient {
  send(request: BackgroundRequestInput): Promise<BackgroundResponse>;
}
export interface SettingsStorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
export interface SettingsBrowserApi {
  readonly storage?: { readonly sync?: SettingsStorageArea; readonly local?: SettingsStorageArea };
}

export const SETTINGS_KEY = 'annotaur:settings';
export const defaultSettings = (): AnnotaurSettings => ({
  webdav: { url: '', username: '', password: '', syncOnChange: true },
  theme: 'system',
  privacy: { telemetryOptIn: false },
  sync: { intervalMinutes: 15 },
  keyboardShortcuts: { hint: 'display-only' },
});

export class SettingsStore {
  #state: SettingsState = {
    settings: defaultSettings(),
    errors: [],
    isSaving: false,
    isLoaded: false,
  };
  #listeners = new Set<SettingsListener>();
  constructor(
    private readonly client: SettingsMessagingClient,
    private readonly api: SettingsBrowserApi = {},
  ) {}
  get state(): SettingsState {
    return this.#state;
  }
  readonly actions = {
    load: async (): Promise<void> => this.load(),
    save: async (): Promise<boolean> => this.save(),
    setWebdav: (patch: Partial<AnnotaurSettings['webdav']>): void => this.setWebdav(patch),
    setTheme: (theme: ThemePreference): void => this.setTheme(theme),
    setSyncInterval: (minutes: number): void => this.setSyncInterval(minutes),
    setTelemetry: (telemetryOptIn: boolean): void => this.#set({ privacy: { telemetryOptIn } }),
    testWebdavConnection: async () => this.testWebdavConnection(),
    runSyncNow: async () => this.runSyncNow(),
    clearAllData: async () => this.clearAllData(),
  };
  subscribe(listener: SettingsListener): () => void {
    this.#listeners.add(listener);
    listener(this.#state);
    return () => this.#listeners.delete(listener);
  }
  async load(): Promise<void> {
    const area = this.#area();
    const record = await area.get(SETTINGS_KEY);
    const parsed = parseSettingsValue(record[SETTINGS_KEY]);
    this.#patch({ settings: parsed, errors: validateSettings(parsed), isLoaded: true });
  }
  async save(): Promise<boolean> {
    const errors = validateSettings(this.#state.settings);
    this.#patch({ errors });
    if (errors.length > 0) return false;
    this.#patch({ isSaving: true });
    await this.#area().set({ [SETTINGS_KEY]: this.#state.settings });
    this.#patch({ isSaving: false });
    return true;
  }
  setWebdav(patch: Partial<AnnotaurSettings['webdav']>): void {
    this.#set({ webdav: { ...this.#state.settings.webdav, ...patch } });
  }
  setTheme(theme: ThemePreference): void {
    this.#set({ theme });
  }
  setSyncInterval(intervalMinutes: number): void {
    this.#set({ sync: { intervalMinutes } });
  }
  async testWebdavConnection(): Promise<{
    readonly ok: boolean;
    readonly latencyMs: number;
    readonly error?: string;
  }> {
    const { url, username, password } = this.#state.settings.webdav;
    const response = await this.client.send({
      type: 'webdav.test',
      credentials: { url, username, password },
    });
    if (response.type !== 'webdav.test') throw new Error('Unexpected WebDAV response');
    return response;
  }
  async clearAllData(): Promise<{
    readonly annotations: number;
    readonly documents: number;
    readonly settings: number;
  }> {
    const response = await this.client.send({ type: 'data.clearAll' });
    if (response.type !== 'data.clearAll') throw new Error('Unexpected clear response');
    return response.deleted;
  }
  async runSyncNow(): Promise<
    Extract<BackgroundResponse, { readonly type: 'sync.runNow' }>['result']
  > {
    const response = await this.client.send({ type: 'sync.runNow', reason: 'manual' });
    if (response.type !== 'sync.runNow') throw new Error('Unexpected sync response');
    return response.result;
  }
  #set(patch: Partial<AnnotaurSettings>): void {
    const settings = { ...this.#state.settings, ...patch };
    this.#patch({ settings, errors: validateSettings(settings) });
  }
  #patch(patch: Partial<SettingsState>): void {
    this.#state = { ...this.#state, ...patch };
    this.#listeners.forEach((listener) => listener(this.#state));
  }
  #area(): SettingsStorageArea {
    return this.api.storage?.sync ?? this.api.storage?.local ?? memoryArea;
  }
}

const memory = new Map<string, unknown>();
const memoryArea: SettingsStorageArea = {
  get(key) {
    return Promise.resolve({ [key]: memory.get(key) });
  },
  set(items) {
    for (const [key, value] of Object.entries(items)) memory.set(key, value);
    return Promise.resolve();
  },
};
export const parseSettingsValue = (value: unknown): AnnotaurSettings => {
  if (!isRecord(value)) return defaultSettings();
  const defaults = defaultSettings();
  const webdav = isRecord(value.webdav) ? value.webdav : {};
  const privacy = isRecord(value.privacy) ? value.privacy : {};
  const sync = isRecord(value.sync) ? value.sync : {};
  return {
    webdav: {
      url: typeof webdav.url === 'string' ? webdav.url : defaults.webdav.url,
      username: typeof webdav.username === 'string' ? webdav.username : defaults.webdav.username,
      password: typeof webdav.password === 'string' ? webdav.password : defaults.webdav.password,
      syncOnChange:
        typeof webdav.syncOnChange === 'boolean'
          ? webdav.syncOnChange
          : defaults.webdav.syncOnChange,
      ...(typeof webdav.lastSync === 'number' ? { lastSync: webdav.lastSync } : {}),
    },
    theme: isTheme(value.theme) ? value.theme : defaults.theme,
    privacy: {
      telemetryOptIn: typeof privacy.telemetryOptIn === 'boolean' ? privacy.telemetryOptIn : false,
    },
    sync: {
      intervalMinutes:
        typeof sync.intervalMinutes === 'number'
          ? sync.intervalMinutes
          : defaults.sync.intervalMinutes,
    },
    keyboardShortcuts: { hint: 'display-only' },
  };
};
export const validateSettings = (settings: AnnotaurSettings): readonly string[] => {
  const errors: string[] = [];
  if (settings.webdav.url.trim().length > 0) {
    try {
      new URL(settings.webdav.url);
    } catch {
      errors.push('WebDAV URL must be a valid URL.');
    }
  }
  if (settings.webdav.username.trim().length > 0 && settings.webdav.password.trim().length === 0)
    errors.push('Password is required when username is provided.');
  if (!isTheme(settings.theme)) errors.push('Theme must be system, light, or dark.');
  if (
    !Number.isInteger(settings.sync.intervalMinutes) ||
    settings.sync.intervalMinutes < 1 ||
    settings.sync.intervalMinutes > 1440
  )
    errors.push('Sync interval must be between 1 and 1440 minutes.');
  return errors;
};
const isTheme = (value: unknown): value is ThemePreference =>
  value === 'system' || value === 'light' || value === 'dark';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
