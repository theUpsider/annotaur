import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  documentId,
  iso8601,
  tagId,
  type BackgroundResponse,
  type DocumentRef,
} from '@shared/index.js';
import { registerAllComponents } from '@/ui/shell/index.js';
import { popupRecentAnnotations } from '../__fixtures__/popup-fixtures.js';
import type { BackgroundRequestInput } from '../data/popup-store.js';
import type { PpGlobalSearch } from './pp-global-search.js';
import './pp-global-search.js';

const documents = (): readonly DocumentRef[] => [
  doc('doc_popup_0', 'Redux Field Notes'),
  doc('doc_popup_1', 'Browser Research'),
  doc('doc_popup_2', 'Design Archive'),
  doc('doc_popup_3', 'Release Journal'),
];

const annotations = () =>
  popupRecentAnnotations(12).map((annotation, index) => ({
    ...annotation,
    selectedText:
      index % 2 === 0
        ? `Redux selector pattern ${index} keeps state derivations predictable`
        : `Unrelated clipped passage ${index}`,
    note: index % 3 === 0 ? 'Redux middleware note' : annotation.note,
    tags: index % 4 === 0 ? [tagId('redux'), tagId('state')] : [],
  }));

beforeEach(() => {
  registerAllComponents();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('pp-global-search', () => {
  it('renders the empty query prompt', async () => {
    /** @requirement FR-064 */
    const { element } = await mount();
    expect(element.shadowRoot!.textContent).toContain('Type to search across all annotations');
  });

  it('debounces input before rendering grouped results', async () => {
    /** @requirement FR-064 */
    vi.useFakeTimers();
    const { element } = await mount();

    search(element, 'redux');
    expect(element.shadowRoot!.querySelectorAll('[role="option"]')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(150);

    expect(element.shadowRoot!.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
    expect(element.shadowRoot!.querySelectorAll('.group').length).toBeGreaterThan(1);
  });

  it('highlights matched substrings and renders color chips, tags, and favorites', async () => {
    /** @requirement FR-064 FR-062 */
    vi.useFakeTimers();
    const { element } = await mount();

    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);

    expect(element.shadowRoot!.querySelector('mark')?.textContent?.toLowerCase()).toBe('redux');
    expect(element.shadowRoot!.querySelector('ann-color-chip')).not.toBeNull();
    expect(element.shadowRoot!.textContent).toContain('state');
    expect(element.shadowRoot!.querySelector('.star')?.textContent).toMatch(/[★☆]/u);
  });

  it('keyboard navigation cycles down and up with aria-selected', async () => {
    /** @requirement FR-064 A11Y-002 */
    vi.useFakeTimers();
    const { element } = await mount();
    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);

    key(element, 'ArrowDown');
    key(element, 'ArrowDown');
    key(element, 'ArrowUp');

    const selected = element.shadowRoot!.querySelectorAll('[aria-selected="true"]');
    expect(selected).toHaveLength(1);
    expect(selected[0]?.getAttribute('data-index')).toBe('1');
  });

  it('Enter activates the selected annotation through messaging', async () => {
    /** @requirement FR-064 */
    vi.useFakeTimers();
    const { element, sent } = await mount();
    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);

    key(element, 'ArrowDown');
    key(element, 'Enter');
    await Promise.resolve();

    expect(sent.at(-1)).toMatchObject({ type: 'annotation.activate' });
  });

  it('clicking a result activates that annotation through messaging', async () => {
    /** @requirement FR-064 */
    vi.useFakeTimers();
    const { element, sent } = await mount();
    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);

    element.shadowRoot!.querySelector<HTMLElement>('[data-result-id]')!.click();
    await Promise.resolve();

    expect(sent.at(-1)).toMatchObject({ type: 'annotation.activate' });
  });

  it('Back button dispatches a navigation event without a store', async () => {
    /** @requirement FR-064 */
    const { element } = await mount();
    const back = vi.fn();
    element.addEventListener('pp-global-search-back', back);

    element
      .shadowRoot!.querySelector('.back')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));

    expect(back).toHaveBeenCalledTimes(1);
  });

  it('uses an unknown document label when a document reference is absent', async () => {
    /** @requirement FR-064 */
    vi.useFakeTimers();
    const sent: BackgroundRequestInput[] = [];
    const element = document.createElement('pp-global-search') as PpGlobalSearch;
    element.client = {
      async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
        sent.push(request);
        if (request.type === 'annotations.list')
          return {
            type: 'annotations.list',
            requestId: 'r',
            annotations: annotations().slice(0, 1),
          };
        if (request.type === 'documents.list')
          return { type: 'documents.list', requestId: 'r', documents: [] };
        return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
      },
    };
    document.body.append(element);
    await Promise.resolve();

    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);

    expect(element.shadowRoot!.textContent).toContain('Unknown document');
    expect(sent.some((request) => request.type === 'documents.list')).toBe(true);
  });

  it('Escape clears query and returns to the prompt', async () => {
    /** @requirement FR-064 */
    vi.useFakeTimers();
    const { element } = await mount();
    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);

    key(element, 'Escape');

    expect(element.shadowRoot!.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(element.shadowRoot!.textContent).toContain('Type to search across all annotations');
  });

  it('renders no-results counts for misses', async () => {
    /** @requirement FR-064 */
    vi.useFakeTimers();
    const { element } = await mount();

    search(element, 'absent-token');
    await vi.advanceTimersByTimeAsync(150);

    expect(element.shadowRoot!.textContent).toContain(
      'No matches in 12 annotations across 4 documents',
    );
  });

  it('exposes listbox, option, selected, and live-region attributes', async () => {
    /** @requirement FR-064 A11Y-001 A11Y-002 */
    vi.useFakeTimers();
    const { element } = await mount();
    search(element, 'redux');
    await vi.advanceTimersByTimeAsync(150);
    key(element, 'ArrowDown');

    expect(element.shadowRoot!.querySelector('[role="listbox"]')).not.toBeNull();
    expect(element.shadowRoot!.querySelector('[role="option"]')).not.toBeNull();
    expect(element.shadowRoot!.querySelector('[aria-selected="true"]')).not.toBeNull();
    expect(element.shadowRoot!.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'matches',
    );
  });
});

const mount = async () => {
  const sent: BackgroundRequestInput[] = [];
  const element = document.createElement('pp-global-search') as PpGlobalSearch;
  element.client = {
    async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
      sent.push(request);
      if (request.type === 'annotations.list')
        return { type: 'annotations.list', requestId: 'r', annotations: annotations() };
      if (request.type === 'documents.list')
        return { type: 'documents.list', requestId: 'r', documents: documents() };
      if (request.type === 'annotation.activate')
        return { type: 'annotation.activate', requestId: 'r', ok: true };
      return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
    },
  };
  document.body.append(element);
  await Promise.resolve();
  await Promise.resolve();
  return { element, sent };
};

const search = (element: PpGlobalSearch, query: string): void => {
  element
    .shadowRoot!.querySelector('ann-search-bar')!
    .dispatchEvent(new CustomEvent('annotaur:search', { detail: { query } }));
};

const key = (element: PpGlobalSearch, value: string): void => {
  element
    .shadowRoot!.querySelector('ann-search-bar')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
};

const doc = (id: string, title: string): DocumentRef => ({
  id: documentId(id),
  url: `https://example.com/${id}`,
  canonicalUrl: `https://example.com/${id}`,
  title,
  createdAt: iso8601('2026-05-07T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-07T00:00:00.000Z'),
});
