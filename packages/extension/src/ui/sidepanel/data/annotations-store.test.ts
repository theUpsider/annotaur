// @requirement FR-002 FR-007 FR-008 FR-010 FR-012 FR-013 FR-014 FR-015 FR-016 NFR-002

import { describe, expect, it, vi } from 'vitest';
import type { BackgroundEvent, BackgroundResponse } from '@shared/index.js';
import { annotationId, tagId } from '@shared/index.js';

import { makeAnnotations, makeDocuments } from '../__fixtures__/sidepanel-fixtures.js';
import {
  AnnotationsStore,
  type BackgroundRequestInput,
  type MessagingClientLike,
} from './annotations-store.js';

describe('AnnotationsStore', () => {
  it('loads annotations and documents on refresh', async () => {
    /** @requirement FR-010 */
    const { store } = harness();
    await store.actions.refresh();
    expect(store.state.annotations).toHaveLength(50);
    expect(store.state.documents).toHaveLength(3);
    expect(store.state.isLoading).toBe(false);
  });

  it('filters by single and multiple tags with OR within category', async () => {
    /** @requirement FR-012 */
    const { store } = await loaded();
    store.actions.toggleTagFilter(tagId('tag_react'));
    const reactOnly = store.getFilteredSorted();
    store.actions.toggleTagFilter(tagId('tag_design'));
    const both = store.getFilteredSorted();
    expect(reactOnly.every((a) => a.tags.includes(tagId('tag_react')))).toBe(true);
    expect(both.length).toBeGreaterThan(reactOnly.length);
  });

  it('combines tag and color categories with AND semantics', async () => {
    /** @requirement FR-002 FR-012 */
    const { store } = await loaded();
    store.actions.toggleTagFilter(tagId('tag_react'));
    store.actions.toggleColorFilter('yellow');
    expect(
      store
        .getFilteredSorted()
        .every((a) => a.tags.includes(tagId('tag_react')) && a.color === 'yellow'),
    ).toBe(true);
  });

  it('filters by multiple colors with OR semantics', async () => {
    /** @requirement FR-002 FR-063 */
    const { store } = await loaded();
    store.actions.toggleColorFilter('yellow');
    store.actions.toggleColorFilter('red');
    expect(new Set(store.getFilteredSorted().map((a) => a.color))).toEqual(
      new Set(['yellow', 'red']),
    );
  });

  it('filters favorites only as an AND with other active filters', async () => {
    /** @requirement FR-062 */
    const { store } = await loaded();
    store.actions.setFavoritesOnly(true);
    store.actions.toggleColorFilter('yellow');

    expect(
      store
        .getFilteredSorted()
        .every((annotation) => annotation.favorite && annotation.color === 'yellow'),
    ).toBe(true);
  });

  it('searches selected text, notes, and tags case-insensitively', async () => {
    /** @requirement FR-012 FR-059 */
    const { store } = await loaded();
    store.actions.setQuery('REACT');
    expect(store.getFilteredSorted().length).toBeGreaterThan(0);
    store.actions.setQuery('follow up note');
    expect(
      store.getFilteredSorted().every((a) => a.note.toLowerCase().includes('follow up note')),
    ).toBe(true);
    store.actions.setQuery('tag_perf');
    expect(store.getFilteredSorted().every((a) => a.tags.includes(tagId('tag_perf')))).toBe(true);
  });

  it('sorts newest, oldest, document, and color', async () => {
    /** @requirement FR-007 FR-008 FR-061 */
    const { store } = await loaded();
    store.actions.setSort('oldest');
    expect(
      store.getFilteredSorted()[0]!.createdAt < store.getFilteredSorted().at(-1)!.createdAt,
    ).toBe(true);
    store.actions.setSort('newest');
    expect(
      store.getFilteredSorted()[0]!.createdAt > store.getFilteredSorted().at(-1)!.createdAt,
    ).toBe(true);
    store.actions.setSort('color');
    expect(store.getFilteredSorted()[0]!.color <= store.getFilteredSorted()[1]!.color).toBe(true);
    store.actions.setSort('document');
    expect(store.getFilteredSorted()[0]).toBeDefined();
  });

  it('groups by document in stable order and supports flat grouping', async () => {
    /** @requirement FR-010 FR-060 */
    const { store } = await loaded();
    expect(store.getGrouped()).toHaveLength(1);
    store.actions.setGrouping('document');
    expect(store.getGrouped()).toHaveLength(3);
    expect(store.getGrouped()[0]!.annotations.length).toBeGreaterThan(0);
  });

  it('filters by document and inclusive created date range', async () => {
    /** @requirement FR-007 FR-008 */
    const { store } = await loaded();
    const documentId = store.state.documents[0]!.id;
    store.actions.setDocumentFilter(documentId);
    store.actions.setDateRange('2026-05-07', '2026-05-07');
    expect(
      store
        .getFilteredSorted()
        .every((a) => a.documentId === documentId && a.createdAt.startsWith('2026-05-07')),
    ).toBe(true);
  });

  it('tracks active filter count and stats', async () => {
    /** @requirement FR-015 */
    const { store } = await loaded();
    store.actions.setQuery('react');
    store.actions.toggleColorFilter('yellow');
    expect(store.getActiveFilterCount()).toBe(2);
    expect(store.getStats().visible).toBe(store.getFilteredSorted().length);
  });

  it('selects one, range, all, and clears selection', async () => {
    /** @requirement FR-013 */
    const { store } = await loaded();
    const ids = store.getVisibleIds();
    store.actions.select(ids[1]!);
    store.actions.selectRange(ids[4]!);
    expect(store.state.selection.size).toBe(4);
    store.actions.selectAll(ids.slice(0, 10));
    expect(store.state.selection.size).toBe(10);
    store.actions.clearSelection();
    expect(store.state.selection.size).toBe(0);
  });

  it('bulk deletes selected annotations and patches state', async () => {
    /** @requirement FR-013 */
    const { store, sent } = await loaded();
    store.actions.selectAll(store.getVisibleIds().slice(0, 3));
    await store.actions.deleteSelected();
    expect(store.state.annotations).toHaveLength(47);
    expect(sent.at(-1)?.type).toBe('annotations.bulkDelete');
  });

  it('optimistically updates selected color and keeps server response', async () => {
    /** @requirement FR-002 FR-013 */
    const { store, sent } = await loaded();
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    await store.actions.setColorForSelected('purple');
    expect(sent.at(-1)?.type).toBe('annotations.bulkSetColor');
    expect(
      store.state.annotations
        .filter((a) => store.state.selection.has(a.id))
        .every((a) => a.color === 'purple'),
    ).toBe(true);
  });

  it('optimistically updates one favorite and selected favorites', async () => {
    /** @requirement FR-062 */
    const { store, sent } = await loaded();
    const ids = store.getVisibleIds().slice(0, 2);

    await store.actions.setFavorite(ids[0]!, true);
    store.actions.selectAll(ids);
    await store.actions.setFavoriteForSelected(false);

    expect(sent.map((request) => request.type)).toContain('annotations.setFavorite');
    expect(sent.at(-1)?.type).toBe('annotations.bulkSetFavorite');
    expect(
      store.state.annotations
        .filter((annotation) => ids.includes(annotation.id))
        .every((annotation) => !annotation.favorite),
    ).toBe(true);
  });

  it('rolls back optimistic favorite updates on error', async () => {
    /** @requirement FR-062 */
    const { store, client } = await loaded();
    const before = store.state.annotations;
    client.failType = 'annotations.bulkSetFavorite';
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));

    await store.actions.setFavoriteForSelected(true);

    expect(store.state.annotations).toBe(before);
    expect(store.state.error).toContain('failed');
  });

  it('rolls back optimistic tag updates on error', async () => {
    /** @requirement FR-013 */
    const { store, client } = await loaded();
    const before = store.state.annotations;
    client.failType = 'annotations.bulkSetTags';
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    await store.actions.setTagsForSelected([tagId('tag_rollback')]);
    expect(store.state.annotations).toBe(before);
    expect(store.state.error).toContain('failed');
  });

  it('exports selected annotations as JSON and Markdown blobs', async () => {
    /** @requirement FR-014 */
    const { store } = await loaded();
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    const json = await store.actions.exportSelected('json');
    const markdown = await store.actions.exportSelected('markdown');
    expect(json.type).toBe('application/json');
    expect(await blobText(markdown)).toContain('>');
  });

  it('patches local state from created, updated, deleted, and imported events', async () => {
    /** @requirement FR-010 */
    const { store, client } = await loaded();
    const created = { ...makeAnnotations(1)[0]!, id: annotationId('ann_event_created') };
    client.emit({ type: 'annotation.created', annotation: created, sequence: 1 });
    expect(store.state.annotations.some((a) => a.id === created.id)).toBe(true);
    client.emit({
      type: 'annotation.updated',
      annotation: { ...created, note: 'patched' },
      sequence: 2,
    });
    expect(store.state.annotations.find((a) => a.id === created.id)?.note).toBe('patched');
    client.emit({
      type: 'annotation.deleted',
      id: created.id,
      documentId: created.documentId,
      sequence: 3,
    });
    expect(store.state.annotations.some((a) => a.id === created.id)).toBe(false);
    client.emit({ type: 'annotation.bulkImported', annotations: [created], sequence: 4 });
    expect(store.state.annotations.some((a) => a.id === created.id)).toBe(true);
  });

  it('refreshes after missed event sequence', async () => {
    /** @requirement FR-015 */
    const { store, client } = await loaded();
    const spy = vi.spyOn(store, 'refresh');
    client.emit({ type: 'annotation.created', annotation: makeAnnotations(1)[0]!, sequence: 9 });
    await Promise.resolve();
    expect(spy).toHaveBeenCalled();
  });

  it('updates documents and sync status from events', async () => {
    /** @requirement FR-015 */
    const { store, client } = await loaded();
    client.emit({ type: 'documents.changed', documents: [makeDocuments()[0]!], sequence: 1 });
    client.emit({ type: 'sync.statusChanged', state: 'error', error: 'offline', sequence: 2 });
    expect(store.state.documents).toHaveLength(1);
    expect(store.state.sync.error).toBe('offline');
  });

  it('activates an annotation through the messaging client', async () => {
    /** @requirement FR-010 */
    const { store, sent } = await loaded();
    await store.actions.activate(store.getVisibleIds()[0]!);
    expect(sent.at(-1)?.type).toBe('annotation.activate');
  });
});

const loaded = async () => {
  const h = harness();
  await h.store.actions.refresh();
  return h;
};
const harness = () => {
  const sent: BackgroundRequestInput[] = [];
  const client = new FakeClient(sent);
  return { store: new AnnotationsStore(client), client, sent };
};
class FakeClient implements MessagingClientLike {
  failType: string | null = null;
  #listeners = new Set<(event: BackgroundEvent) => void>();
  annotations = [...makeAnnotations()];
  documents = [...makeDocuments()];
  constructor(private readonly sent: BackgroundRequestInput[]) {}
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    this.sent.push(request);
    if (this.failType === request.type) throw new Error(`${request.type} failed`);
    if (request.type === 'annotations.list')
      return { type: 'annotations.list', requestId: 'r', annotations: this.annotations };
    if (request.type === 'documents.list')
      return { type: 'documents.list', requestId: 'r', documents: this.documents };
    if (request.type === 'annotations.bulkDelete')
      return { type: 'annotations.bulkDelete', requestId: 'r', annotations: [] };
    if (request.type === 'annotations.bulkSetColor')
      return {
        type: 'annotations.bulkSetColor',
        requestId: 'r',
        annotations: this.annotations
          .filter((a) => request.ids.includes(a.id))
          .map((a) => ({ ...a, color: request.color })),
      };
    if (request.type === 'annotations.bulkSetTags')
      return {
        type: 'annotations.bulkSetTags',
        requestId: 'r',
        annotations: this.annotations
          .filter((a) => request.ids.includes(a.id))
          .map((a) => ({ ...a, tags: request.tagIds })),
      };
    if (request.type === 'annotations.setFavorite')
      return {
        type: 'annotations.setFavorite',
        requestId: 'r',
        annotation: {
          ...this.annotations.find((a) => a.id === request.id)!,
          favorite: request.value,
        },
      };
    if (request.type === 'annotations.bulkSetFavorite')
      return {
        type: 'annotations.bulkSetFavorite',
        requestId: 'r',
        annotations: this.annotations
          .filter((a) => request.ids.includes(a.id))
          .map((a) => ({ ...a, favorite: request.value })),
      };
    if (request.type === 'annotations.export')
      return {
        type: 'annotations.export',
        requestId: 'r',
        content: request.format === 'json' ? '{"annotations":[]}' : '> exported',
        mimeType: request.format === 'json' ? 'application/json' : 'text/markdown',
      };
    return { type: 'annotation.activate', requestId: 'r', ok: true };
  }
  subscribe(listener: (event: BackgroundEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  emit(event: BackgroundEvent): void {
    this.#listeners.forEach((listener) => listener(event));
  }
}
const blobText = async (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(blob);
  });
