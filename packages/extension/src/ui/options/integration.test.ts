import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundResponse } from '@shared/index.js';
import { mountOptions } from './controller/options-controller.js';
import {
  SettingsStore,
  type BackgroundRequestInput,
  type SettingsStorageArea,
} from './data/settings-store.js';
import { optionAnnotations, sampleCommands } from './__fixtures__/options-fixtures.js';
import type { OpData } from './components/op-data.js';

vi.mock('webextension-polyfill', () => ({
  default: {
    commands: { getAll: vi.fn(async () => sampleCommands()) },
    runtime: { getBrowserInfo: vi.fn(async () => ({ name: 'Chrome' })) },
  },
}));

const area = (): SettingsStorageArea & { readonly setCalls: Record<string, unknown>[] } => {
  const data = new Map<string, unknown>();
  const setCalls: Record<string, unknown>[] = [];
  return {
    setCalls,
    get: vi.fn(async (key: string) => ({ [key]: data.get(key) })),
    set: vi.fn(async (items: Record<string, unknown>) => {
      setCalls.push(items);
      for (const [key, value] of Object.entries(items)) data.set(key, value);
    }),
  };
};
let createdUrls: Blob[] = [];
const createClient = () => ({
  send: vi.fn(async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
    if (request.type === 'webdav.test')
      return { type: 'webdav.test', requestId: 'r', ok: true, latencyMs: 5 };
    if (request.type === 'annotations.export')
      return {
        type: 'annotations.export',
        requestId: 'r',
        content: '{"annotations":[]}',
        mimeType: 'application/json',
      };
    if (request.type === 'annotations.bulkImport')
      return {
        type: 'annotations.bulkImport',
        requestId: 'r',
        imported: request.annotations.length,
      };
    if (request.type === 'data.clearAll')
      return {
        type: 'data.clearAll',
        requestId: 'r',
        deleted: { annotations: 7, documents: 2, settings: 1 },
      };
    return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
  }),
});

beforeEach(() => {
  document.body.replaceChildren();
  window.location.hash = '';
  createdUrls = [];
  URL.createObjectURL = (blob: Blob) => {
    createdUrls.push(blob);
    return 'blob:annotations';
  };
  URL.revokeObjectURL = () => undefined;
  HTMLAnchorElement.prototype.click = vi.fn();
  vi.useRealTimers();
});

describe('options integration', () => {
  it('mounts options and switches tabs via click plus hash', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="sync"]')
      ?.click();
    expect(window.location.hash).toBe('#sync');
    expect(handle.root.querySelector<HTMLElement>('op-sync')?.hidden).toBe(false);
  });

  it('invalid WebDAV URL renders inline error', async () => {
    const client = createClient();
    const store = new SettingsStore(client, { storage: { sync: area() } });
    const handle = await mountOptions(document.body, store, client);
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="sync"]')
      ?.click();
    handle.root
      .querySelector('op-sync')
      ?.shadowRoot?.querySelector('ann-input[name="url"]')
      ?.dispatchEvent(
        new CustomEvent('annotaur:input', { detail: { name: 'url', value: 'bad url' } }),
      );
    expect(store.state.errors[0]).toContain('valid URL');
    expect(
      handle.root
        .querySelector('op-sync')
        ?.shadowRoot?.querySelector('ann-input[name="url"]')
        ?.getAttribute('error'),
    ).toContain('valid URL');
  });

  it('valid autosave fires and live region announces saved', async () => {
    vi.useFakeTimers();
    const storage = area();
    const client = createClient();
    const store = new SettingsStore(client, { storage: { sync: storage } });
    const handle = await mountOptions(document.body, store, client);
    store.actions.setWebdav({ url: 'https://dav.example' });
    await vi.advanceTimersByTimeAsync(450);
    expect(storage.setCalls.length).toBeGreaterThan(0);
    await Promise.resolve();
    expect(handle.shell.liveRegion.element.textContent).toContain('Saved');
  });

  it('theme select changes root theme attribute', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    const select = handle.root
      .querySelector('op-general')
      ?.shadowRoot?.querySelector<HTMLSelectElement>('select');
    select!.value = 'dark';
    select!.dispatchEvent(new Event('change'));
    expect(document.documentElement.getAttribute('data-annotaur-theme')).toBe('dark');
    expect(handle.root.querySelector('op-general')?.shadowRoot?.textContent).toContain('General');
  });

  it('export JSON triggers a blob download with the correct MIME path', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="data"]')
      ?.click();
    handle.root
      .querySelector('op-data')
      ?.shadowRoot?.querySelector('.export-json')
      ?.dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    expect(client.send).toHaveBeenCalledWith({
      type: 'annotations.export',
      ids: [],
      format: 'json',
    });
    expect(createdUrls[0]).toBeInstanceOf(Blob);
  });

  it('import valid JSON commits and toast confirms', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="data"]')
      ?.click();
    const data = handle.root.querySelector<OpData>('op-data')!;
    data.connectedCallback();
    await data.importText(
      'annotations.json',
      JSON.stringify({ annotations: optionAnnotations().slice(0, 3) }),
    );
    const importCall = client.send.mock.calls.find(
      ([request]) => request.type === 'annotations.bulkImport',
    );
    expect(importCall?.[0].type).toBe('annotations.bulkImport');
    expect(
      importCall?.[0].type === 'annotations.bulkImport' ? importCall[0].annotations[0]?.id : '',
    ).toBe('ann_options_0');
    expect(document.querySelector('ann-toast-host')?.shadowRoot?.textContent).toContain(
      'Imported 3 annotations',
    );
  });

  it('import invalid JSON shows an error and does not commit', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="data"]')
      ?.click();
    const input = handle.root
      .querySelector('op-data')
      ?.shadowRoot?.querySelector<HTMLInputElement>('.import');
    Object.defineProperty(input, 'files', { value: [new File(['{bad'], 'annotations.json')] });
    input!.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.send).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'annotations.bulkImport' }),
    );
    expect(document.querySelector('ann-toast-host')).not.toBeNull();
  });

  it('clear-all flow requires type-to-confirm gate', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="data"]')
      ?.click();
    const data = handle.root.querySelector('op-data')!;
    data
      .shadowRoot!.querySelector('.clear')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    data.shadowRoot!.querySelector<HTMLInputElement>('.confirm')!.value = 'DELETE';
    data
      .shadowRoot!.querySelector('.clear')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    expect(client.send).toHaveBeenCalledTimes(1);
    expect(client.send).toHaveBeenCalledWith({ type: 'data.clearAll' });
  });

  it('shortcuts list renders browser commands', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.root
      .querySelector('op-tabs')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('[data-tab="shortcuts"]')
      ?.click();
    await Promise.resolve();
    expect(handle.root.querySelector('op-shortcuts')?.shadowRoot?.textContent).toContain(
      'Annotate current selection',
    );
    expect(
      handle.root.querySelector('op-shortcuts')?.shadowRoot?.querySelectorAll('tbody tr'),
    ).toHaveLength(3);
  });

  it('dispose removes shell root and listeners', async () => {
    const client = createClient();
    const handle = await mountOptions(
      document.body,
      new SettingsStore(client, { storage: { sync: area() } }),
      client,
    );
    handle.dispose();
    window.location.hash = '#data';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(document.getElementById('annotaur-options-root')).toBeNull();
    expect(document.querySelector('ann-toast-host')).toBeNull();
  });
});
