import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundResponse } from '@shared/index.js';
import { registerAllComponents } from '@/ui/shell/index.js';
import { SettingsStore, type BackgroundRequestInput } from '../data/settings-store.js';
import { optionAnnotations, sampleCommands } from '../__fixtures__/options-fixtures.js';
import type { OpGeneral } from './op-general.js';
import type { OpSync } from './op-sync.js';
import type { OpShortcuts } from './op-shortcuts.js';
import type { OpData } from './op-data.js';
import './index.js';

const createClient = () => ({
  send: vi.fn(async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
    if (request.type === 'webdav.test')
      return { type: 'webdav.test', requestId: 'r', ok: true, latencyMs: 8 };
    if (request.type === 'data.clearAll')
      return {
        type: 'data.clearAll',
        requestId: 'r',
        deleted: { annotations: 4, documents: 1, settings: 1 },
      };
    if (request.type === 'sync.runNow')
      return {
        type: 'sync.runNow',
        requestId: 'r',
        result: {
          pushed: 1,
          pulled: 1,
          deletedRemote: 0,
          deletedLocal: 0,
          conflicts: [],
          errors: [],
        },
      };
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
    if (request.type === 'annotations.list')
      return {
        type: 'annotations.list',
        requestId: 'r',
        annotations: optionAnnotations().slice(0, 2),
      };
    if (request.type === 'documents.list')
      return {
        type: 'documents.list',
        requestId: 'r',
        documents: [
          {
            id: 'doc_options_a' as never,
            url: 'https://example.com',
            canonicalUrl: 'https://example.com',
            title: 'Example',
            createdAt: '2026-05-06T00:00:00.000Z' as never,
            updatedAt: '2026-05-06T00:00:00.000Z' as never,
          },
        ],
      };
    if (request.type === 'tags.list') return { type: 'tags.list', requestId: 'r', tags: [] };
    if (request.type === 'recovery.snapshotNow')
      return { type: 'recovery.snapshotNow', requestId: 'r', snapshot: recoverySnapshot() };
    if (request.type === 'recovery.list')
      return { type: 'recovery.list', requestId: 'r', snapshots: [recoverySnapshot()] };
    if (request.type === 'recovery.delete')
      return { type: 'recovery.delete', requestId: 'r', ok: true };
    if (request.type === 'recovery.restore')
      return { type: 'recovery.restore', requestId: 'r', restored: 2 };
    return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
  }),
});
let createdUrls: Blob[] = [];
let revokedUrls: string[] = [];
const append = <ElementType extends HTMLElement>(name: string): ElementType => {
  const element = document.createElement(name) as ElementType;
  document.body.append(element);
  return element;
};

beforeEach(() => {
  registerAllComponents();
  document.body.replaceChildren();
  window.location.hash = '';
  createdUrls = [];
  revokedUrls = [];
  URL.createObjectURL = (blob: Blob) => {
    createdUrls.push(blob);
    return 'blob:download';
  };
  URL.revokeObjectURL = (url: string) => {
    revokedUrls.push(url);
  };
  HTMLAnchorElement.prototype.click = vi.fn();
});

describe('options components', () => {
  it('tabs reflect hash, dispatch changes, and support arrow keys', () => {
    const component = append<HTMLElement>('op-tabs');
    const change = vi.fn();
    component.addEventListener('annotaur:tab-change', change);
    component.shadowRoot!.querySelector<HTMLButtonElement>('[data-tab="sync"]')!.click();
    component
      .shadowRoot!.querySelector<HTMLButtonElement>('[data-tab="sync"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(window.location.hash).toBe('#sync');
    expect(change).toHaveBeenCalledTimes(1);
    expect(component.shadowRoot!.querySelector('[aria-selected="true"]')?.textContent).toContain(
      'Sync',
    );
  });

  it('general renders about metadata and updates theme plus telemetry', () => {
    const client = createClient();
    const component = append<OpGeneral>('op-general');
    const store = new SettingsStore(client);
    component.store = store;
    const select = component.shadowRoot!.querySelector<HTMLSelectElement>('select')!;
    select.value = 'dark';
    select.dispatchEvent(new Event('change'));
    const checkbox = component.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    expect(component.shadowRoot!.textContent).toContain('David Fischer');
    expect(store.state.settings.theme).toBe('dark');
    expect(store.state.settings.privacy.telemetryOptIn).toBe(true);
  });

  it('general privacy details toggle emits an event and expands content', () => {
    const component = append<OpGeneral>('op-general');
    component.store = new SettingsStore(createClient());
    const toggle = vi.fn();
    component.addEventListener('annotaur:privacy-toggle', toggle);
    component.shadowRoot!.querySelector<HTMLButtonElement>('.privacy')!.click();
    expect(component.shadowRoot!.textContent).toContain('WebDAV endpoint');
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('sync form updates WebDAV fields and interval', () => {
    const component = append<OpSync>('op-sync');
    const store = new SettingsStore(createClient());
    component.store = store;
    component.shadowRoot!.querySelector('ann-input[name="url"]')!.dispatchEvent(
      new CustomEvent('annotaur:input', {
        detail: { name: 'url', value: 'https://dav.example' },
      }),
    );
    component
      .shadowRoot!.querySelector('ann-input[name="interval"]')!
      .dispatchEvent(
        new CustomEvent('annotaur:input', { detail: { name: 'interval', value: '45' } }),
      );
    expect(store.state.settings.webdav.url).toBe('https://dav.example');
    expect(store.state.settings.sync.intervalMinutes).toBe(45);
  });

  it('sync test connection emits toast and clear credentials uses confirmation dialog', async () => {
    const component = append<OpSync>('op-sync');
    const store = new SettingsStore(createClient());
    store.actions.setWebdav({ url: 'https://dav.example', username: 'david', password: 'secret' });
    component.store = store;
    const toast = vi.fn();
    component.addEventListener('annotaur:toast', toast);
    component
      .shadowRoot!.querySelector('.test')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    component
      .shadowRoot!.querySelector('.clear')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.confirm-clear')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    expect(toast).toHaveBeenCalled();
    expect(store.state.settings.webdav.password).toBe('');
  });

  it('sync now button sends run message and emits toast', async () => {
    const client = createClient();
    const component = append<OpSync>('op-sync');
    component.store = new SettingsStore(client);
    const toast = vi.fn();
    component.addEventListener('annotaur:toast', toast);
    component
      .shadowRoot!.querySelector('.run-now')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    await Promise.resolve();
    expect(client.send).toHaveBeenCalledWith({ type: 'sync.runNow', reason: 'manual' });
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
  });

  it('shortcuts render commands, browser-native links, and reload events', async () => {
    const component = append<OpShortcuts>('op-shortcuts');
    component.commandsApi = { getAll: vi.fn(async () => sampleCommands()) };
    component.runtimeApi = { getBrowserInfo: vi.fn(async () => ({ name: 'Firefox' })) };
    await component.connectedCallback();
    const reload = vi.fn();
    component.addEventListener('annotaur:shortcuts-reload', reload);
    component.shadowRoot!.querySelector<HTMLButtonElement>('.reload')!.click();
    expect(component.shadowRoot!.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(component.shadowRoot!.querySelector('a')?.getAttribute('href')).toBe('about:addons');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('data export creates a JSON download and settings download', async () => {
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    component.connectedCallback();
    component
      .shadowRoot!.querySelector('.export-json')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.settings')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    expect(client.send).toHaveBeenCalledWith({
      type: 'annotations.export',
      ids: [],
      format: 'json',
    });
    expect(createdUrls.length).toBeGreaterThan(0);
    expect(revokedUrls[0]).toBe('blob:download');
  });

  it('data import commits valid files and reports invalid files', async () => {
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    const toast = vi.fn();
    component.addEventListener('annotaur:toast', toast);
    await component.importText(
      'annotations.json',
      JSON.stringify({ annotations: optionAnnotations().slice(0, 2) }),
    );
    const importCall = client.send.mock.calls.find(
      ([request]) => request.type === 'annotations.bulkImport',
    );
    expect(importCall?.[0].type).toBe('annotations.bulkImport');
    expect(
      importCall?.[0].type === 'annotations.bulkImport' ? importCall[0].annotations[0]?.id : '',
    ).toBe('ann_options_0');
    const detail = (toast.mock.calls[0]?.[0] as CustomEvent<{ message: string }> | undefined)
      ?.detail;
    expect(detail?.message).toBe('Imported 2 annotations');
  });

  it('data import reports invalid JSON and Markdown import works', async () => {
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    const toast = vi.fn();
    component.addEventListener('annotaur:toast', toast);
    await component.importText('annotations.json', '{bad');
    await component.importText('annotations.md', 'Imported\n> quoted highlight');
    const importCall = client.send.mock.calls.find(
      ([request]) => request.type === 'annotations.bulkImport',
    );
    expect(importCall?.[0].type).toBe('annotations.bulkImport');
    expect(
      importCall?.[0].type === 'annotations.bulkImport' ? importCall[0].annotations.length : 0,
    ).toBe(1);
    expect(toast.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('data clear all requires DELETE confirmation before calling store', async () => {
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    component
      .shadowRoot!.querySelector('.clear')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    component.shadowRoot!.querySelector<HTMLInputElement>('.confirm')!.value = 'DELETE';
    component
      .shadowRoot!.querySelector('.clear')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    expect(client.send).toHaveBeenCalledTimes(1);
    expect(client.send).toHaveBeenCalledWith({ type: 'data.clearAll' });
  });

  it('data export PDF triggers a PDF download name', async () => {
    /** @requirement FR-031 */
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    component.connectedCallback();
    component
      .shadowRoot!.querySelector('.export-pdf')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await vi.waitFor(() => expect(createdUrls.length).toBeGreaterThan(0));
    expect(client.send).toHaveBeenCalledWith({
      type: 'annotations.list',
      allDocuments: true,
      includeDeleted: true,
    });
  });

  it('data export full backup downloads a backup envelope', async () => {
    /** @requirement FR-032 */
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    component.connectedCallback();
    component
      .shadowRoot!.querySelector('.export-backup')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await vi.waitFor(() => expect(createdUrls.length).toBeGreaterThan(0));
    await expect(readBlobText(createdUrls.at(-1)!)).resolves.toContain('annotaur.backup');
  });

  it('backup import prompts for mode and imports backup annotations', async () => {
    /** @requirement FR-033 */
    const confirm = vi
      .spyOn(globalThis, 'confirm')
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true);
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    await component.importText('backup.json', await createdBackupText());
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(client.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'annotations.bulkImport' }),
    );
    confirm.mockRestore();
  });

  it('recovery section snapshots lists restores and deletes snapshots', async () => {
    /** @requirement FR-176 FR-177 */
    const confirm = vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    const client = createClient();
    const component = append<OpData>('op-data');
    component.store = new SettingsStore(client);
    component.client = client;
    component.connectedCallback();
    await vi.waitFor(() =>
      expect(component.shadowRoot!.querySelectorAll('.snapshot-row')).toHaveLength(1),
    );
    component
      .shadowRoot!.querySelector('.snapshot-now')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.restore-replace')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.delete-snapshot')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await vi.waitFor(() =>
      expect(client.send).toHaveBeenCalledWith({ type: 'recovery.delete', id: 'rec_test' }),
    );
    expect(client.send).toHaveBeenCalledWith({ type: 'recovery.snapshotNow', reason: 'manual' });
    expect(client.send).toHaveBeenCalledWith({
      type: 'recovery.restore',
      id: 'rec_test',
      mode: 'replace',
    });
    confirm.mockRestore();
  });
});

const recoverySnapshot = () => ({
  id: 'rec_test',
  createdAt: 1,
  reason: 'manual' as const,
  annotations: optionAnnotations().slice(0, 1),
  documents: [],
  tags: [],
  sizeBytes: 100,
});

const createdBackupText = async (): Promise<string> => {
  const { buildBackup, serializeBackup } = await import('../data/backup.js');
  return serializeBackup(
    buildBackup({
      annotations: optionAnnotations().slice(0, 1),
      documents: [],
      tags: [],
      settings: {},
    }),
  );
};

const readBlobText = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () =>
      resolve(typeof reader.result === 'string' ? reader.result : ''),
    );
    reader.addEventListener('error', () => reject(reader.error ?? new Error('read failed')));
    reader.readAsText(blob);
  });
