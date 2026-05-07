import { describe, expect, it, vi } from 'vitest';
import { iso8601, type BackgroundEvent, type BackgroundResponse } from '@shared/index.js';
import { PopupStore, computeStats, type BackgroundRequestInput } from './popup-store.js';
import {
  popupAnnotation,
  popupListResponse,
  popupRecentAnnotations,
  popupSelectionProbe,
  popupStatsFixture,
} from '../__fixtures__/popup-fixtures.js';

const createClient = (annotations = popupRecentAnnotations(6), hasSelection = true) => {
  const listeners = new Set<(event: BackgroundEvent) => void>();
  const send = vi.fn(async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
    switch (request.type) {
      case 'annotations.list':
        return { type: 'annotations.list', requestId: 'r', annotations };
      case 'selection.probe':
        return { type: 'selection.probe', requestId: 'r', hasSelection, snippet: 'selected' };
      case 'sidepanel.toggle':
        return { type: 'sidepanel.toggle', requestId: 'r', open: true };
      case 'sidepanel.openWithFocus':
        return { type: 'sidepanel.openWithFocus', requestId: 'r', open: true };
      case 'selection.annotate':
        return { type: 'selection.annotate', requestId: 'r', ok: true };
      case 'annotation.activate':
        return { type: 'annotation.activate', requestId: 'r', ok: true };
      default:
        return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
    }
  });
  return {
    send,
    subscribe(listener: (event: BackgroundEvent) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(event: BackgroundEvent) {
      listeners.forEach((listener) => listener(event));
    },
  };
};

describe('PopupStore', () => {
  it('switches between home and global search views', () => {
    /** @requirement FR-064 */
    const store = new PopupStore(createClient());

    store.actions.showGlobalSearch();
    expect(store.state.view).toBe('global-search');
    store.actions.showHome();
    expect(store.state.view).toBe('home');
  });

  it('refresh loads stats, recent annotations, and selection state', async () => {
    const client = createClient();
    const store = new PopupStore(client);
    await store.actions.refresh();
    expect(store.state.stats.total).toBe(6);
    expect(store.state.recent).toHaveLength(5);
    expect(store.state.hasSelection).toBe(true);
    expect(client.send).toHaveBeenCalledWith({ type: 'annotations.list', allDocuments: true });
  });

  it('computes today and this-week buckets from timestamps', () => {
    const stats = computeStats(
      [popupAnnotation(0), popupAnnotation(8)],
      new Date('2026-05-07T12:00:00.000Z'),
    );
    expect(stats.today).toBe(1);
    expect(stats.thisWeek).toBe(2);
    expect(stats.byColor.yellow).toBeGreaterThanOrEqual(1);
  });

  it('create event prepends recent annotations and caps at five rows', async () => {
    const client = createClient(popupRecentAnnotations(5));
    const store = new PopupStore(client);
    await store.actions.refresh();
    const created = { ...popupAnnotation(99), updatedAt: iso8601('2026-05-08T00:00:00.000Z') };
    client.emit({ type: 'annotation.created', annotation: created, sequence: 1 });
    expect(store.state.recent).toHaveLength(5);
    expect(store.state.recent[0]?.id).toBe(created.id);
  });

  it('delete event removes the annotation and recomputes total', async () => {
    const client = createClient(popupRecentAnnotations(2));
    const store = new PopupStore(client);
    await store.actions.refresh();
    client.emit({
      type: 'annotation.deleted',
      id: popupAnnotation(0).id,
      documentId: popupAnnotation(0).documentId,
      sequence: 1,
    });
    expect(store.state.recent.some((item) => item.id === popupAnnotation(0).id)).toBe(false);
    expect(store.state.stats.total).toBe(1);
  });

  it('sync event updates the status pill state', async () => {
    const client = createClient();
    const store = new PopupStore(client);
    client.emit({ type: 'sync.statusChanged', state: 'error', error: 'offline', sequence: 1 });
    expect(store.state.syncStatus.state).toBe('error');
    expect(store.state.syncStatus.error).toBe('offline');
  });

  it('toggleSidePanel forwards the correct request and stores open state', async () => {
    const client = createClient();
    const store = new PopupStore(client);
    await store.actions.toggleSidePanel();
    expect(client.send).toHaveBeenCalledWith({ type: 'sidepanel.toggle' });
    expect(store.state.sidePanelOpen).toBe(true);
  });

  it('probeSelection sets hasSelection and keeps the snippet', async () => {
    const client = createClient([], true);
    const store = new PopupStore(client);
    await store.actions.probeSelection();
    expect(store.state.hasSelection).toBe(true);
    expect(store.state.selectionSnippet).toBe('selected');
  });

  it('missed event sequence triggers a full refresh', async () => {
    const client = createClient(popupRecentAnnotations(3));
    const store = new PopupStore(client);
    client.emit({ type: 'annotation.created', annotation: popupAnnotation(8), sequence: 1 });
    client.emit({ type: 'annotation.created', annotation: popupAnnotation(9), sequence: 3 });
    await Promise.resolve();
    await Promise.resolve();
    expect(client.send).toHaveBeenCalledWith({ type: 'annotations.list', allDocuments: true });
    expect(store.state.error).toBeNull();
  });

  it('openOptions calls the browser options API', async () => {
    const openOptionsPage = vi.fn(async () => undefined);
    const store = new PopupStore(createClient(), { runtime: { openOptionsPage } });
    await store.actions.openOptions();
    expect(openOptionsPage).toHaveBeenCalledTimes(1);
    expect(store.state.error).toBeNull();
  });

  it('refresh error path records a message and clears loading', async () => {
    const send = vi.fn(async (): Promise<BackgroundResponse> => {
      throw new Error('network down');
    });
    const store = new PopupStore({ send });
    await store.actions.refresh();
    expect(store.state.error).toBe('network down');
    expect(store.state.isLoading).toBe(false);
  });

  it('unsubscribe prevents later listener notifications', async () => {
    const client = createClient();
    const store = new PopupStore(client);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    client.emit({ type: 'annotation.updated', annotation: popupAnnotation(3), sequence: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.state.recent).toHaveLength(1);
  });

  it('popup fixtures expose reusable stats and response payloads', () => {
    expect(popupStatsFixture().byColor.purple).toBe(1);
    expect(popupSelectionProbe(false).hasSelection).toBe(false);
    expect(popupListResponse(2).annotations).toHaveLength(2);
  });
});
