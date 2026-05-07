import { describe, expect, it, vi } from 'vitest';
import type { BackgroundEvent, BackgroundResponse, ConflictView } from '@shared/index.js';

import { annotation } from '../../../../tests/fixtures/messages.js';
import type { BackgroundRequestInput, MessagingClientLike } from '../data/annotations-store.js';
import { ConflictsStore } from '../stores/conflicts-store.js';
import './sp-conflict-badge.js';
import './sp-conflict-review.js';
import './sp-conflict-merge-editor.js';
import type { SpConflictReview } from './sp-conflict-review.js';
import type { SpConflictMergeEditor } from './sp-conflict-merge-editor.js';

describe('conflict side panel components', () => {
  it('badge hides when count is zero', () => {
    /** @requirement FR-101 */
    const badge = document.createElement('sp-conflict-badge');
    document.body.append(badge);
    expect(badge.shadowRoot?.textContent).toContain('No conflicts');
  });

  it('badge renders count and emits review event', async () => {
    /** @requirement FR-101 A11Y-021 */
    const store = await loadedStore();
    const badge = document.createElement('sp-conflict-badge') as HTMLElement & {
      store: ConflictsStore;
    };
    badge.store = store;
    const open = vi.fn();
    badge.addEventListener('sp-conflicts-review', open);
    document.body.append(badge);
    badge.shadowRoot?.querySelector('button')?.dispatchEvent(new MouseEvent('click'));
    expect(badge.shadowRoot?.textContent).toContain('1');
    expect(open).toHaveBeenCalled();
  });

  it('review opens dialog with conflict rows and changed diff cells', async () => {
    /** @requirement FR-102 A11Y-020 */
    const store = await loadedStore();
    const review = document.createElement('sp-conflict-review') as SpConflictReview;
    review.store = store;
    document.body.append(review);
    await review.open();
    expect(review.shadowRoot?.querySelector('[role="dialog"]')).not.toBeNull();
    expect(review.shadowRoot?.querySelectorAll('[data-diff="changed"]').length).toBeGreaterThan(0);
  });

  it('review resolves keep local from a row action', async () => {
    /** @requirement FR-103 A11Y-021 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.refresh();
    const review = document.createElement('sp-conflict-review') as SpConflictReview;
    review.store = store;
    document.body.append(review);
    await review.open();
    review.shadowRoot?.querySelector<HTMLButtonElement>('[data-action="keep-local"]')?.click();
    await Promise.resolve();
    expect(client.sent).toContainEqual({
      type: 'conflicts.resolve',
      id: annotation.id,
      resolution: 'keep-local',
    });
  });

  it('review resolves keep remote and selected batches', async () => {
    /** @requirement FR-104 FR-106 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.refresh();
    const review = document.createElement('sp-conflict-review') as SpConflictReview;
    review.store = store;
    document.body.append(review);
    await review.open();
    review.shadowRoot?.querySelector<HTMLInputElement>('[data-select]')?.click();
    review.shadowRoot?.querySelector<HTMLButtonElement>('.batch-remote')?.click();
    await Promise.resolve();
    expect(client.sent.map((request) => request.type)).toContain('conflicts.resolveBatch');
  });

  it('review opens merge editor and returns to list on cancel', async () => {
    /** @requirement FR-105 A11Y-020 */
    const store = await loadedStore();
    const review = document.createElement('sp-conflict-review') as SpConflictReview;
    review.store = store;
    document.body.append(review);
    await review.open();
    review.shadowRoot?.querySelector<HTMLButtonElement>('[data-action="merge"]')?.click();
    expect(review.shadowRoot?.querySelector('sp-conflict-merge-editor')).not.toBeNull();
    review.shadowRoot
      ?.querySelector('sp-conflict-merge-editor')
      ?.dispatchEvent(new CustomEvent('sp-conflict-merge-cancel', { bubbles: true }));
    expect(review.shadowRoot?.querySelector('.list')).not.toBeNull();
  });

  it('review closes with Escape', async () => {
    /** @requirement A11Y-020 */
    const store = await loadedStore();
    const review = document.createElement('sp-conflict-review') as SpConflictReview;
    review.store = store;
    document.body.append(review);
    await review.open();
    review.shadowRoot
      ?.querySelector('.dialog')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(review.shadowRoot?.querySelector('[role="dialog"]')).toBeNull();
  });

  it('merge editor renders local remote panels and saves merged payload', async () => {
    /** @requirement FR-105 A11Y-021 */
    const client = new Client();
    const store = new ConflictsStore(client);
    const editor = document.createElement('sp-conflict-merge-editor') as SpConflictMergeEditor;
    editor.store = store;
    editor.conflict = view();
    document.body.append(editor);
    const note = editor.shadowRoot?.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
    if (note !== null && note !== undefined) note.value = 'merged note';
    editor.shadowRoot
      ?.querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    expect(client.sent.at(0)).toMatchObject({ type: 'conflicts.resolve', resolution: 'merge' });
  });

  it('merge editor handles non-annotation snapshots as missing panels', () => {
    /** @requirement FR-105 */
    const editor = document.createElement('sp-conflict-merge-editor') as SpConflictMergeEditor;
    editor.conflict = { ...view(), localSnapshot: null, remoteSnapshot: { value: 'remote' } };
    document.body.append(editor);
    expect(editor.shadowRoot?.textContent).toContain('Missing');
  });
});

const loadedStore = async (): Promise<ConflictsStore> => {
  const store = new ConflictsStore(new Client());
  await store.refresh();
  return store;
};

class Client implements MessagingClientLike {
  readonly sent: BackgroundRequestInput[] = [];
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    this.sent.push(request);
    if (request.type === 'conflicts.list')
      return { type: 'conflicts.list', requestId: 'r', conflicts: [view()] };
    if (request.type === 'conflicts.resolve')
      return { type: 'conflicts.resolve', requestId: 'r', outcome: { ok: true, resolvedAt: 1 } };
    if (request.type === 'conflicts.resolveBatch')
      return {
        type: 'conflicts.resolveBatch',
        requestId: 'r',
        result: { resolved: request.ids, failed: [] },
      };
    return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
  }
  subscribe(_listener: (event: BackgroundEvent) => void): () => void {
    return () => undefined;
  }
}

const view = (): ConflictView => ({
  resourceKind: 'annotation',
  resourceId: annotation.id,
  localChecksum: 'local',
  remoteChecksum: 'remote',
  remoteETag: 'e2',
  detectedAt: 1,
  localUpdatedAt: 2,
  remoteUpdatedAt: 3,
  localSnapshot: annotation,
  remoteSnapshot: { ...annotation, note: 'remote', color: 'blue' },
});
