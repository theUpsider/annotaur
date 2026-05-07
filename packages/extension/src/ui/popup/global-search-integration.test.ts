import { beforeEach, describe, expect, it, vi } from 'vitest';
import { documentId, iso8601, type BackgroundResponse, type DocumentRef } from '@shared/index.js';
import { registerAllComponents } from '@/ui/shell/index.js';
import { popupRecentAnnotations } from './__fixtures__/popup-fixtures.js';
import type { BackgroundRequestInput } from './data/popup-store.js';
import type { PpGlobalSearch } from './components/pp-global-search.js';
import './components/pp-global-search.js';

beforeEach(() => {
  registerAllComponents();
  document.body.replaceChildren();
  vi.useFakeTimers();
});

describe('popup global search integration', () => {
  it('searches grouped results, activates by keyboard, and renders empty and miss states', async () => {
    /** @requirement FR-064 */
    const sent: BackgroundRequestInput[] = [];
    const search = document.createElement('pp-global-search') as PpGlobalSearch;
    search.client = { send: client(sent) };
    document.body.append(search);
    await Promise.resolve();
    await Promise.resolve();

    expect(search.shadowRoot!.textContent).toContain('Type to search across all annotations');
    emitSearch(search, 'redux');
    await vi.advanceTimersByTimeAsync(150);
    expect(search.shadowRoot!.querySelectorAll('.group')).toHaveLength(3);
    expect(search.shadowRoot!.querySelectorAll('[role="option"]').length).toBeGreaterThan(5);

    emitKey(search, 'ArrowDown');
    emitKey(search, 'ArrowDown');
    emitKey(search, 'ArrowDown');
    emitKey(search, 'Enter');
    await Promise.resolve();
    expect(sent.at(-1)).toMatchObject({ type: 'annotation.activate' });
    expect('id' in sent.at(-1)!).toBe(true);

    emitKey(search, 'Escape');
    expect(search.shadowRoot!.textContent).toContain('Type to search across all annotations');
    emitSearch(search, 'no-matches-here');
    await vi.advanceTimersByTimeAsync(150);
    expect(search.shadowRoot!.textContent).toContain(
      'No matches in 12 annotations across 3 documents',
    );
  });
});

const client =
  (sent: BackgroundRequestInput[]) =>
  async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
    sent.push(request);
    if (request.type === 'annotations.list')
      return { type: 'annotations.list', requestId: 'r', annotations: data() };
    if (request.type === 'documents.list')
      return { type: 'documents.list', requestId: 'r', documents: docs() };
    if (request.type === 'annotation.activate')
      return { type: 'annotation.activate', requestId: 'r', ok: true };
    return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
  };

const data = () =>
  popupRecentAnnotations(12).map((annotation, index) => ({
    ...annotation,
    documentId: documentId(`doc_popup_${index % 3}`),
    selectedText: `Redux architecture note ${index} across document ${index % 3}`,
  }));

const docs = (): readonly DocumentRef[] => [
  doc(0, 'Redux Alpha'),
  doc(1, 'Redux Beta'),
  doc(2, 'Redux Gamma'),
];

const doc = (index: number, title: string): DocumentRef => ({
  id: documentId(`doc_popup_${index}`),
  url: `https://example.com/${index}`,
  canonicalUrl: `https://example.com/${index}`,
  title,
  createdAt: iso8601('2026-05-07T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-07T00:00:00.000Z'),
});

const emitSearch = (element: PpGlobalSearch, query: string): void => {
  element
    .shadowRoot!.querySelector('ann-search-bar')!
    .dispatchEvent(new CustomEvent('annotaur:search', { detail: { query } }));
};

const emitKey = (element: PpGlobalSearch, key: string): void => {
  element
    .shadowRoot!.querySelector('ann-search-bar')!
    .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
};
