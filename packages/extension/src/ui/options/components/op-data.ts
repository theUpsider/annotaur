// @requirement FR-029 FR-030 FR-031 FR-032 FR-033 FR-176 FR-177 A11Y-001

import type { SettingsStore } from '../data/settings-store.js';
import { parseImportText, serializeSettings } from '../data/import-export.js';
import { serializeBackup, buildBackup } from '../data/backup.js';
import type {
  Annotation,
  BackgroundRequest,
  BackgroundResponse,
  DocumentRef,
  Tag,
} from '@shared/index.js';

type RequestInput = BackgroundRequest extends infer Request
  ? Request extends BackgroundRequest
    ? Omit<Request, 'requestId'>
    : never
  : never;
export interface DataClient {
  send(request: RequestInput): Promise<BackgroundResponse>;
}
export class OpData extends HTMLElement {
  store: SettingsStore | null = null;
  client: DataClient | null = null;
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
  }
  async importText(name: string, text: string): Promise<void> {
    const parsedImport = parseImportText(name, text);
    if (parsedImport.kind === 'backup') {
      const mode = this.#chooseImportMode();
      if (mode === null) return;
      const response = await this.client?.send({
        type: 'annotations.bulkImport',
        annotations: parsedImport.backup.annotations,
      });
      if (response?.type === 'annotations.bulkImport')
        this.#toast(`Imported backup with ${response.imported} annotations in ${mode} mode`);
      return;
    }
    if (parsedImport.errors.length > 0 && parsedImport.annotations.length === 0) {
      this.#toast(parsedImport.errors[0]!);
      return;
    }
    const response = await this.client?.send({
      type: 'annotations.bulkImport',
      annotations: parsedImport.annotations,
    });
    if (response?.type === 'annotations.bulkImport')
      this.#toast(`Imported ${response.imported} annotations`);
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${styles()}</style><section><h2>Data</h2><div class="card"><h3>Annotations</h3><ann-button class="export-json">Export JSON</ann-button><ann-button class="export-md" variant="secondary">Export Markdown</ann-button><ann-button class="export-pdf" variant="secondary">Export PDF</ann-button><ann-button class="export-backup" variant="secondary">Export full backup</ann-button><input class="import" type="file" accept=".json,.md,application/json,text/markdown"></div><div class="card"><h3>Settings</h3><ann-button class="settings">Export settings</ann-button></div><div class="card recovery"><h3>Recovery</h3><ann-button class="snapshot-now">Snapshot now</ann-button><ann-button class="restore-latest" variant="secondary">Restore most recent</ann-button><div class="snapshot-list" aria-live="polite"></div></div><div class="card danger"><h3>Clear all data</h3><label>Type DELETE to confirm<input class="confirm" aria-label="Type DELETE to confirm"></label><ann-button class="clear" variant="danger">Clear all data</ann-button></div></section>`;
    this.shadowRoot!.querySelector('.export-json')?.addEventListener(
      'annotaur:button-click',
      () => void this.#exportAnnotations('json'),
    );
    this.shadowRoot!.querySelector('.export-md')?.addEventListener(
      'annotaur:button-click',
      () => void this.#exportAnnotations('markdown'),
    );
    this.shadowRoot!.querySelector('.export-pdf')?.addEventListener(
      'annotaur:button-click',
      () => void this.#exportPdf(),
    );
    this.shadowRoot!.querySelector('.export-backup')?.addEventListener(
      'annotaur:button-click',
      () => void this.#exportBackup(),
    );
    this.shadowRoot!.querySelector('.settings')?.addEventListener('annotaur:button-click', () =>
      this.#download(
        'annotaur-settings.json',
        serializeSettings(this.store!.state.settings),
        'application/json',
      ),
    );
    this.shadowRoot!.querySelector('.import')?.addEventListener(
      'change',
      (event) => void this.#import(event),
    );
    this.shadowRoot!.querySelector('.clear')?.addEventListener(
      'annotaur:button-click',
      () => void this.#clear(),
    );
    this.shadowRoot!.querySelector('.snapshot-now')?.addEventListener(
      'annotaur:button-click',
      () => void this.#snapshotNow(),
    );
    this.shadowRoot!.querySelector('.restore-latest')?.addEventListener(
      'annotaur:button-click',
      () => void this.#restoreLatest(),
    );
    void this.#loadRecovery();
  }
  async #exportAnnotations(format: 'json' | 'markdown'): Promise<void> {
    const response = await this.client?.send({ type: 'annotations.export', ids: [], format });
    if (response?.type === 'annotations.export')
      this.#download(
        `annotaur-annotations.${format === 'json' ? 'json' : 'md'}`,
        response.content,
        response.mimeType,
      );
  }
  async #import(event: Event): Promise<void> {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (file === undefined) return;
    const text = await readFileText(file);
    await this.importText(file.name, text);
  }
  async #exportPdf(): Promise<void> {
    const data = await this.#loadUserData();
    const { exportAnnotationsPdf } = await import('../data/pdf-export.js');
    const bytes = await exportAnnotationsPdf(data.annotations, data.documents, {
      title: 'Annotaur annotations export',
    });
    this.#downloadBytes(`annotaur-export-${dateStamp()}.pdf`, bytes, 'application/pdf');
  }
  async #exportBackup(): Promise<void> {
    const data = await this.#loadUserData();
    const backup = buildBackup({ ...data, settings: settingsRecord(this.store?.state.settings) });
    this.#download(
      `annotaur-backup-${dateStamp()}.json`,
      serializeBackup(backup),
      'application/json',
    );
  }
  async #loadUserData(): Promise<{
    readonly annotations: readonly Annotation[];
    readonly documents: readonly DocumentRef[];
    readonly tags: readonly Tag[];
  }> {
    const [annotationsResponse, documentsResponse, tagsResponse] = await Promise.all([
      this.client?.send({ type: 'annotations.list', allDocuments: true, includeDeleted: true }),
      this.client?.send({ type: 'documents.list' }),
      this.client?.send({ type: 'tags.list' }),
    ]);
    return {
      annotations:
        annotationsResponse?.type === 'annotations.list' ? annotationsResponse.annotations : [],
      documents: documentsResponse?.type === 'documents.list' ? documentsResponse.documents : [],
      tags: tagsResponse?.type === 'tags.list' ? tagsResponse.tags : [],
    };
  }
  async #snapshotNow(): Promise<void> {
    const response = await this.client?.send({ type: 'recovery.snapshotNow', reason: 'manual' });
    if (response?.type === 'recovery.snapshotNow') this.#toast('Recovery snapshot saved');
    await this.#loadRecovery();
  }
  async #restoreLatest(): Promise<void> {
    const snapshots = await this.#recoveryList();
    const latest = snapshots[0];
    if (latest === undefined) {
      this.#toast('No recovery snapshots available');
      return;
    }
    await this.#restoreSnapshot(latest.id, 'merge');
  }
  async #loadRecovery(): Promise<void> {
    const container = this.shadowRoot!.querySelector<HTMLElement>('.snapshot-list');
    if (container === null) return;
    const snapshots = await this.#recoveryList();
    container.replaceChildren(
      ...snapshots.map((snapshot) => {
        const row = document.createElement('div');
        row.className = 'snapshot-row';
        row.innerHTML = `<span>${new Date(snapshot.createdAt).toLocaleString()} · ${snapshot.reason} · ${formatBytes(snapshot.sizeBytes)}</span><ann-button class="restore-merge" variant="secondary">Restore (merge)</ann-button><ann-button class="restore-replace" variant="danger">Restore (replace)</ann-button><ann-button class="delete-snapshot" variant="secondary">Delete</ann-button>`;
        row
          .querySelector('.restore-merge')
          ?.addEventListener(
            'annotaur:button-click',
            () => void this.#restoreSnapshot(snapshot.id, 'merge'),
          );
        row
          .querySelector('.restore-replace')
          ?.addEventListener(
            'annotaur:button-click',
            () => void this.#restoreSnapshot(snapshot.id, 'replace'),
          );
        row
          .querySelector('.delete-snapshot')
          ?.addEventListener('annotaur:button-click', () => void this.#deleteSnapshot(snapshot.id));
        return row;
      }),
    );
  }
  async #recoveryList(): Promise<
    Extract<BackgroundResponse, { readonly type: 'recovery.list' }>['snapshots']
  > {
    const response = await this.client?.send({ type: 'recovery.list' });
    return response?.type === 'recovery.list' ? response.snapshots : [];
  }
  async #restoreSnapshot(id: string, mode: 'merge' | 'replace'): Promise<void> {
    if (mode === 'replace' && !confirm('Replace existing data with this recovery snapshot?'))
      return;
    const response = await this.client?.send({ type: 'recovery.restore', id, mode });
    if (response?.type === 'recovery.restore')
      this.#toast(`Restored ${response.restored} annotations`);
  }
  async #deleteSnapshot(id: string): Promise<void> {
    await this.client?.send({ type: 'recovery.delete', id });
    await this.#loadRecovery();
  }
  async #clear(): Promise<void> {
    const value = this.shadowRoot!.querySelector<HTMLInputElement>('.confirm')?.value;
    if (value !== 'DELETE') {
      this.#toast('Type DELETE to confirm.');
      return;
    }
    const deleted = await this.store?.actions.clearAllData();
    this.#toast(`Cleared ${deleted?.annotations ?? 0} annotations`);
  }
  #download(name: string, content: string, type: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }
  #downloadBytes(name: string, content: Uint8Array, type: string): void {
    const bytes = new Uint8Array(content);
    const url = URL.createObjectURL(new Blob([bytes.buffer], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }
  #chooseImportMode(): 'merge' | 'replace' | null {
    // Decision: backup import defaults to merge; replace requires a second confirmation to protect local data.
    if (!confirm('Import this Annotaur backup? Press OK to merge, Cancel to stop.')) return null;
    return confirm(
      'Replace existing annotations, documents, tags, and settings instead of merging?',
    )
      ? 'replace'
      : 'merge';
  }
  #toast(message: string): void {
    this.dispatchEvent(
      new CustomEvent('annotaur:toast', { detail: { message }, bubbles: true, composed: true }),
    );
  }
}
const styles = (): string =>
  `:host{display:block}section{display:grid;gap:16px}.card{border:1px solid var(--ann-color-border);border-radius:18px;background:var(--ann-color-surface);padding:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.recovery{align-items:flex-start}.snapshot-list{display:grid;gap:8px;flex-basis:100%}.snapshot-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.danger{border-color:color-mix(in srgb,var(--ann-color-danger) 40%,var(--ann-color-border))}.confirm{height:38px;border:1px solid var(--ann-color-border);border-radius:10px;padding:0 10px}`;
const dateStamp = (): string => new Date().toISOString().slice(0, 10);
const formatBytes = (bytes: number): string => `${Math.ceil(bytes / 1024)} KB`;
const settingsRecord = (settings: unknown): Record<string, unknown> =>
  typeof settings === 'object' && settings !== null
    ? Object.fromEntries(Object.entries(settings))
    : {};
const readFileText = async (file: File): Promise<string> => {
  if ('text' in file && typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      const result = reader.result;
      resolve(typeof result === 'string' ? result : '');
    });
    reader.addEventListener('error', () =>
      reject(reader.error ?? new Error('Could not read file')),
    );
    reader.readAsText(file);
  });
};
if (customElements.get('op-data') === undefined) customElements.define('op-data', OpData);
