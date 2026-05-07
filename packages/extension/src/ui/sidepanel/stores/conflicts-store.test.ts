import { describe, expect, it, vi } from 'vitest';
import type { BackgroundEvent, BackgroundResponse, ConflictView } from '@shared/index.js';

import { annotation } from '../../../../tests/fixtures/messages.js';
import type { BackgroundRequestInput, MessagingClientLike } from '../data/annotations-store.js';
import { ConflictsStore } from './conflicts-store.js';

describe('ConflictsStore', () => {
  it('refreshes conflict views from background', async () => {
    /** @requirement FR-101 FR-102 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.refresh();
    expect(store.state.count).toBe(1);
    expect(store.state.conflicts[0]?.resourceId).toBe(annotation.id);
  });

  it('notifies listeners on state changes', async () => {
    /** @requirement FR-101 A11Y-021 */
    const store = new ConflictsStore(new Client());
    const listener = vi.fn();
    store.subscribe(listener);
    await store.refresh();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('tracks selected conflicts and select all toggle', async () => {
    /** @requirement FR-106 */
    const store = new ConflictsStore(new Client());
    await store.refresh();
    store.actions.toggle(annotation.id);
    expect(store.state.selected.has(annotation.id)).toBe(true);
    store.actions.selectAll();
    expect(store.state.selected.size).toBe(0);
  });

  it('resolves single conflicts and announces outcome', async () => {
    /** @requirement FR-103 A11Y-021 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.refresh();
    await expect(store.actions.resolve(annotation.id, 'keep-local')).resolves.toMatchObject({
      ok: true,
    });
    expect(store.state.announcement).toBe('Resolved: keep local');
    expect(client.sent.map((request) => request.type)).toContain('conflicts.resolve');
  });

  it('sends merged payload for merge resolution', async () => {
    /** @requirement FR-105 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.actions.resolve(annotation.id, 'merge', { note: 'merged' });
    expect(client.sent.at(-2)).toMatchObject({
      type: 'conflicts.resolve',
      mergedPayload: { note: 'merged' },
    });
  });

  it('resolves selected conflicts as a batch', async () => {
    /** @requirement FR-106 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.refresh();
    store.actions.toggle(annotation.id);
    await store.actions.resolveSelected('keep-remote');
    expect(client.sent).toContainEqual({
      type: 'conflicts.resolveBatch',
      ids: [annotation.id],
      resolution: 'keep-remote',
    });
  });

  it('refreshes when conflicts changed event arrives', async () => {
    /** @requirement FR-101 FR-107 A11Y-021 */
    const client = new Client();
    const store = new ConflictsStore(client);
    client.emit({ type: 'conflicts.changed', count: 3 });
    await Promise.resolve();
    expect(store.state.announcement).toContain('3 conflicts');
    expect(client.sent.at(-1)).toMatchObject({ type: 'conflicts.list' });
  });

  it('records refresh errors without throwing', async () => {
    /** @requirement FR-101 */
    const client = new Client();
    client.failList = true;
    const store = new ConflictsStore(client);
    await store.refresh();
    expect(store.state.error).toContain('failed');
  });

  it('dispose stops event listeners and clear selection empties selection', async () => {
    /** @requirement FR-101 FR-106 */
    const client = new Client();
    const store = new ConflictsStore(client);
    await store.refresh();
    store.actions.toggle(annotation.id);
    store.actions.clearSelection();
    expect(store.state.selected.size).toBe(0);
    store.dispose();
    client.emit({ type: 'conflicts.changed', count: 4 });
    await Promise.resolve();
    expect(store.state.count).toBe(1);
  });

  it('keeps error announcement when resolution fails', async () => {
    /** @requirement FR-103 A11Y-021 */
    const client = new Client();
    client.failResolve = true;
    const store = new ConflictsStore(client);
    await store.actions.resolve(annotation.id, 'keep-remote');
    expect(store.state.error).toBe('denied');
  });

  it('announces partial batch failures', async () => {
    /** @requirement FR-106 A11Y-021 */
    const client = new Client();
    client.partialBatch = true;
    const store = new ConflictsStore(client);
    await store.refresh();
    store.actions.toggle(annotation.id);
    await store.actions.resolveSelected('keep-local');
    expect(store.state.announcement).toContain('1 failed');
  });
});

class Client implements MessagingClientLike {
  readonly sent: BackgroundRequestInput[] = [];
  readonly listeners = new Set<(event: BackgroundEvent) => void>();
  failList = false;
  failResolve = false;
  partialBatch = false;
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    this.sent.push(request);
    if (request.type === 'conflicts.list') {
      if (this.failList) throw new Error('list failed');
      return { type: 'conflicts.list', requestId: 'r', conflicts: [view()] };
    }
    if (request.type === 'conflicts.resolve') {
      return this.failResolve
        ? {
            type: 'conflicts.resolve',
            requestId: 'r',
            outcome: { ok: false, reason: 'storage-error', details: 'denied' },
          }
        : { type: 'conflicts.resolve', requestId: 'r', outcome: { ok: true, resolvedAt: 1 } };
    }
    if (request.type === 'conflicts.resolveBatch') {
      return this.partialBatch
        ? {
            type: 'conflicts.resolveBatch',
            requestId: 'r',
            result: {
              resolved: [],
              failed: [{ id: request.ids[0] ?? 'missing', reason: 'storage-error' }],
            },
          }
        : {
            type: 'conflicts.resolveBatch',
            requestId: 'r',
            result: { resolved: request.ids, failed: [] },
          };
    }
    return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
  }
  subscribe(listener: (event: BackgroundEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(event: BackgroundEvent): void {
    this.listeners.forEach((listener) => listener(event));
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
  remoteSnapshot: { ...annotation, note: 'remote' },
});
