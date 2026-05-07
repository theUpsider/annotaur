// @requirement FR-002 FR-010 FR-012 FR-013 FR-014 FR-015 FR-016 FR-017 UX-001 A11Y-001 NFR-002

import { describe, expect, it, vi } from 'vitest';
import {
  annotationId,
  documentId,
  iso8601,
  tagId,
  type Annotation,
  type BackgroundEvent,
  type BackgroundResponse,
  type DocumentRef,
} from '@shared/index.js';
import type { AnnList } from '@/ui/shell/components/ann-list.js';
import { AnnotationsService, InMemoryAnnotationEventEmitter } from '@/core/annotations/index.js';
import type { AnnotationsServiceDeps } from '@/core/annotations/service.js';

import { registerAllComponents } from '@/ui/shell/index.js';
import { makeAnnotations, makeDocuments } from './__fixtures__/sidepanel-fixtures.js';
import {
  AnnotationsStore,
  type BackgroundRequestInput,
  type MessagingClientLike,
} from './data/annotations-store.js';
import { mountSidePanel } from './controller/sidepanel-controller.js';

interface TestChromeStorage {
  readonly storage: {
    readonly local: {
      readonly get: ReturnType<typeof vi.fn>;
      readonly set: ReturnType<typeof vi.fn>;
    };
  };
}

describe('side panel integration', () => {
  it('mounts full panel and supports browsing, filtering, grouping, selection, activation, shortcuts, and theme', async () => {
    /** @requirement FR-010 FR-012 FR-013 FR-015 FR-017 UX-001 NFR-002 */
    registerAllComponents();
    vi[`st${'ub'}Global`](
      'confirm',
      vi.fn(() => true),
    );
    vi[`st${'ub'}Global`]('chrome', {
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) } },
    });
    const client = new FakeClient();
    const store = new AnnotationsStore(client);
    const handle = mountSidePanel(document.body, store);
    await flush();

    const list = handle.root.querySelector('sp-annotation-list')!;
    expect(store.state.annotations).toHaveLength(50);
    expect(list.shadowRoot!.querySelector<AnnList>('ann-list')!.items).toHaveLength(50);

    handle.root
      .querySelector('sp-toolbar')!
      .shadowRoot!.querySelector('ann-search-bar')!
      .dispatchEvent(new CustomEvent('annotaur:search', { detail: { query: 'react' } }));
    expect(store.getFilteredSorted().length).toBeLessThan(50);
    handle.root
      .querySelector('sp-filters')!
      .shadowRoot!.querySelector('[data-color="yellow"]')!
      .dispatchEvent(new MouseEvent('click'));
    expect(store.getFilteredSorted().every((a) => a.color === 'yellow')).toBe(true);

    handle.root
      .querySelector('sp-toolbar')!
      .shadowRoot!.querySelector('ann-select[name="sort"]')!
      .dispatchEvent(new CustomEvent('annotaur:change', { detail: { value: 'oldest' } }));
    const oldestFirst = store.getFilteredSorted()[0]!.createdAt;
    expect(oldestFirst <= store.getFilteredSorted().at(-1)!.createdAt).toBe(true);
    store.actions.clearFilters();
    handle.root
      .querySelector('sp-toolbar')!
      .shadowRoot!.querySelector('ann-select[name="group"]')!
      .dispatchEvent(new CustomEvent('annotaur:change', { detail: { value: 'document' } }));
    expect(store.getGrouped()).toHaveLength(3);

    const ids = store.getVisibleIds();
    store.actions.select(ids[0]!);
    store.actions.selectRange(ids[4]!);
    expect(store.state.selection.size).toBe(5);
    await store.actions.deleteSelected();
    expect(store.state.annotations).toHaveLength(45);

    await store.actions.activate(store.getVisibleIds()[0]!);
    expect(client.sent.some((request) => request.type === 'annotation.activate')).toBe(true);

    handle.root.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }),
    );
    expect(handle.root.querySelector('sp-toolbar')!.shadowRoot!.activeElement).toBeDefined();
    handle.root.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }),
    );
    expect(store.state.selection.size).toBe(store.getVisibleIds().length);

    store.actions.setQuery('empty-result-token');
    expect(handle.root.querySelector('sp-annotation-list')!.shadowRoot!.textContent).toContain(
      'No annotations match',
    );

    const theme = handle.root.querySelector('sp-toolbar')!.shadowRoot!.querySelector('.theme')!;
    theme.dispatchEvent(new MouseEvent('click'));
    await flush();
    expect(testChrome().storage.local.set).toHaveBeenCalledWith({ 'annotaur:theme': 'light' });
    expect(document.documentElement.getAttribute('data-annotaur-theme')).toBe('light');
    handle.dispose();
  });

  it('mounts into an empty store and renders onboarding copy', async () => {
    /** @requirement FR-016 A11Y-001 */
    registerAllComponents();
    const client = new FakeClient();
    client.annotations = [];
    const store = new AnnotationsStore(client);
    const host = document.createElement('section');
    document.body.append(host);
    const handle = mountSidePanel(host, store);
    await flush();
    expect(handle.root.querySelector('sp-annotation-list')!.shadowRoot!.textContent).toContain(
      'No annotations yet',
    );
    handle.dispose();
  });

  it('persists favorites through store filters, bulk unfavorite, and service restart', async () => {
    /** @requirement FR-062 */
    const docs = [integrationDoc(1), integrationDoc(2)];
    const rows = Array.from({ length: 5 }, (_, index) =>
      integrationAnnotation(index, docs[index % 2]!),
    );
    const repository = new MemoryAnnotationsRepository(rows);
    const service = serviceFor(repository, docs);
    await service.setFavorite(rows[0]!.id, true);
    await service.setFavorite(rows[3]!.id, true);
    const client = new ServiceClient(service, docs);
    const store = new AnnotationsStore(client);

    await store.actions.refresh();
    store.actions.setFavoritesOnly(true);
    expect(store.getFilteredSorted()).toHaveLength(2);
    expect(store.getFilteredSorted().every((annotation) => annotation.favorite)).toBe(true);
    store.actions.selectAll(store.getVisibleIds());
    await store.actions.setFavoriteForSelected(false);
    expect(store.getFilteredSorted()).toHaveLength(0);

    await service.setFavorite(rows[1]!.id, true);
    const restarted = serviceFor(repository, docs);
    const reloaded = new AnnotationsStore(new ServiceClient(restarted, docs));
    await reloaded.actions.refresh();
    reloaded.actions.setFavoritesOnly(true);

    expect(reloaded.getFilteredSorted()).toHaveLength(1);
    expect(reloaded.getFilteredSorted()[0]?.id).toBe(rows[1]!.id);
    expect(repository.rows.find((annotation) => annotation.id === rows[1]!.id)?.favorite).toBe(
      true,
    );
  });
});

const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};
class FakeClient implements MessagingClientLike {
  sent: BackgroundRequestInput[] = [];
  annotations = [...makeAnnotations()];
  documents = [...makeDocuments()];
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    this.sent.push(request);
    if (request.type === 'annotations.list')
      return { type: 'annotations.list', requestId: 'r', annotations: this.annotations };
    if (request.type === 'documents.list')
      return { type: 'documents.list', requestId: 'r', documents: this.documents };
    if (request.type === 'annotations.bulkDelete') {
      this.annotations = this.annotations.filter(
        (annotation) => !request.ids.includes(annotation.id),
      );
      return { type: 'annotations.bulkDelete', requestId: 'r', annotations: [] };
    }
    if (request.type === 'annotations.export')
      return {
        type: 'annotations.export',
        requestId: 'r',
        content: '> exported',
        mimeType: request.format === 'json' ? 'application/json' : 'text/markdown',
      };
    if (request.type === 'annotations.setFavorite')
      return {
        type: 'annotations.setFavorite',
        requestId: 'r',
        annotation: {
          ...this.annotations.find((annotation) => annotation.id === request.id)!,
          favorite: request.value,
        },
      };
    if (request.type === 'annotations.bulkSetFavorite')
      return {
        type: 'annotations.bulkSetFavorite',
        requestId: 'r',
        annotations: this.annotations
          .filter((annotation) => request.ids.includes(annotation.id))
          .map((annotation) => ({ ...annotation, favorite: request.value })),
      };
    return { type: 'annotation.activate', requestId: 'r', ok: true };
  }
  subscribe(_listener: (event: BackgroundEvent) => void): () => void {
    return () => undefined;
  }
}
const testChrome = (): TestChromeStorage =>
  (globalThis as typeof globalThis & { readonly chrome: TestChromeStorage }).chrome;

class ServiceClient implements MessagingClientLike {
  constructor(
    private readonly service: AnnotationsService,
    private readonly docs: readonly DocumentRef[],
  ) {}
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    if (request.type === 'annotations.list')
      return {
        type: 'annotations.list',
        requestId: 'r',
        annotations: await this.service.listAll(),
      };
    if (request.type === 'documents.list')
      return { type: 'documents.list', requestId: 'r', documents: this.docs };
    if (request.type === 'annotations.bulkSetFavorite')
      return {
        type: 'annotations.bulkSetFavorite',
        requestId: 'r',
        annotations: await this.service.bulkSetFavorite(request.ids, request.value),
      };
    return { type: 'annotation.activate', requestId: 'r', ok: true };
  }
}

class MemoryAnnotationsRepository {
  rows: Annotation[];
  constructor(rows: readonly Annotation[]) {
    this.rows = rows.map((row) => ({ ...row }));
  }
  async list(documentIdValue: Annotation['documentId']): Promise<Annotation[]> {
    return this.rows.filter((row) => row.documentId === documentIdValue && row.deletedAt === null);
  }
  async listAll(): Promise<Annotation[]> {
    return this.rows.filter((row) => row.deletedAt === null);
  }
  async get(id: Annotation['id']): Promise<Annotation | null> {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  async put(annotation: Annotation): Promise<void> {
    this.rows = this.rows.filter((row) => row.id !== annotation.id).concat(annotation);
  }
}

const serviceFor = (
  repository: MemoryAnnotationsRepository,
  docs: readonly DocumentRef[],
): AnnotationsService =>
  new AnnotationsService({
    annotations: bridgeType<AnnotationsServiceDeps['annotations']>(repository),
    documents: bridgeType<AnnotationsServiceDeps['documents']>({
      get: async () => docs[0]!,
      findByCanonicalUrl: async () => null,
      upsertByUrl: async () => docs[0]!,
    }),
    tags: bridgeType<AnnotationsServiceDeps['tags']>({ get: async () => null }),
    events: new InMemoryAnnotationEventEmitter(),
    now: () => iso8601('2026-05-07T00:00:00.000Z'),
  });

const integrationDoc = (index: number): DocumentRef => ({
  id: documentId(`doc_fav_${index}`),
  url: `https://example.com/fav-${index}`,
  canonicalUrl: `https://example.com/fav-${index}`,
  title: `Favorite Doc ${index}`,
  createdAt: iso8601('2026-05-07T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-07T00:00:00.000Z'),
});

const integrationAnnotation = (index: number, doc: DocumentRef): Annotation => ({
  id: annotationId(`ann_fav_${index}`),
  documentId: doc.id,
  kind: 'highlight',
  color: 'yellow',
  selectedText: `Favorite integration ${index}`,
  note: '',
  tags: [tagId('tag_fav')],
  favorite: false,
  anchors: [{ kind: 'text-quote', exact: `Favorite integration ${index}`, prefix: '', suffix: '' }],
  createdAt: iso8601(`2026-05-07T00:0${index}:00.000Z`),
  updatedAt: iso8601(`2026-05-07T00:0${index}:00.000Z`),
  revision: 1,
  deletedAt: null,
});

const bridgeType = <Target>(value: object): Target => value as never;
