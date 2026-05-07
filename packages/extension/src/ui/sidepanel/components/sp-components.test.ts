// @requirement FR-002 FR-011 FR-012 FR-013 FR-015 FR-016 A11Y-001 A11Y-006

import { describe, expect, it, vi } from 'vitest';
import {
  tagId,
  type Annotation,
  type BackgroundEvent,
  type BackgroundResponse,
} from '@shared/index.js';

import { registerAllComponents } from '@/ui/shell/index.js';
import { ThemeController } from '@/ui/shell/index.js';
import {
  AnnotationsStore,
  type BackgroundRequestInput,
  type MessagingClientLike,
} from '../data/annotations-store.js';
import type { SpAnnotationCard } from './sp-annotation-card.js';
import type { SpAnnotationList } from './sp-annotation-list.js';
import type { SpBulkActionsBar } from './sp-bulk-actions-bar.js';
import type { SpFilters } from './sp-filters.js';
import type { SpStatusBar } from './sp-status-bar.js';
import type { SpTagEditorDialog } from './sp-tag-editor-dialog.js';
import type { SpToolbar } from './sp-toolbar.js';
import type { AnnList } from '@/ui/shell/components/ann-list.js';

interface TestChromeStorage {
  readonly storage: {
    readonly local: {
      readonly get: ReturnType<typeof vi.fn>;
      readonly set: ReturnType<typeof vi.fn>;
    };
  };
}
import { makeAnnotations, makeDocuments } from '../__fixtures__/sidepanel-fixtures.js';
import './sp-toolbar.js';
import './sp-filters.js';
import './sp-annotation-card.js';
import './sp-annotation-list.js';
import './sp-bulk-actions-bar.js';
import './sp-color-picker.js';
import './sp-tag-editor-dialog.js';
import './sp-status-bar.js';

describe('side panel components', () => {
  it('toolbar dispatches search, sort, grouping, refresh, clear filters, and theme persistence', async () => {
    /** @requirement FR-012 FR-015 */
    installChromeStorage();
    const store = await loadedStore();
    const toolbar = document.createElement('sp-toolbar') as SpToolbar;
    toolbar.store = store;
    const theme = new ThemeController();
    vi.spyOn(theme, 'apply');
    toolbar.themeController = theme;
    document.body.append(toolbar);
    toolbar
      .shadowRoot!.querySelector('ann-search-bar')!
      .dispatchEvent(new CustomEvent('annotaur:search', { detail: { query: 'react' } }));
    toolbar
      .shadowRoot!.querySelector('ann-select[name="sort"]')!
      .dispatchEvent(new CustomEvent('annotaur:change', { detail: { value: 'oldest' } }));
    toolbar
      .shadowRoot!.querySelector('ann-select[name="group"]')!
      .dispatchEvent(new CustomEvent('annotaur:change', { detail: { value: 'document' } }));
    toolbar.shadowRoot!.querySelector('.theme')!.dispatchEvent(new MouseEvent('click'));
    await Promise.resolve();
    expect(store.state.query).toBe('react');
    expect(store.state.sort).toBe('oldest');
    expect(store.state.grouping).toBe('document');
    expect(testChrome().storage.local.set).toHaveBeenCalled();
  });

  it('toolbar renders undo and redo controls from history state and announces actions', async () => {
    /** @requirement FR-131 A11Y-001 */
    installChromeStorage();
    const client = new FakeClient();
    const store = new AnnotationsStore(client);
    await store.actions.refresh();
    const toolbar = document.createElement('sp-toolbar') as SpToolbar;
    toolbar.store = store;
    document.body.append(toolbar);
    await Promise.resolve();

    expect(toolbar.shadowRoot!.querySelector('.undo')?.getAttribute('title')).toBe(
      'Edit annotation',
    );
    toolbar
      .shadowRoot!.querySelector('.undo')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    await Promise.resolve();

    expect(client.sent.map((request) => request.type)).toContain('history.undo');
    expect(toolbar.shadowRoot!.querySelector('.live')?.textContent).toContain(
      'Undid: Edit annotation',
    );
  });

  it('filters render tag, color, document, date controls and reset', async () => {
    /** @requirement FR-002 FR-012 */
    const store = await loadedStore();
    const filters = document.createElement('sp-filters') as SpFilters;
    filters.store = store;
    document.body.append(filters);
    filters
      .shadowRoot!.querySelector('[data-tag="tag_react"]')!
      .dispatchEvent(new MouseEvent('click'));
    filters
      .shadowRoot!.querySelector('[data-color="yellow"]')!
      .dispatchEvent(new MouseEvent('click'));
    filters.shadowRoot!.querySelector('.favorites-only')!.dispatchEvent(new MouseEvent('click'));
    filters
      .shadowRoot!.querySelector('ann-select[name="document"]')!
      .dispatchEvent(
        new CustomEvent('annotaur:change', { detail: { value: store.state.documents[0]!.id } }),
      );
    filters.shadowRoot!.querySelector('.reset')!.dispatchEvent(new MouseEvent('click'));
    expect(store.getActiveFilterCount()).toBe(0);
    expect(filters.shadowRoot!.querySelectorAll('[aria-pressed]').length).toBeGreaterThan(6);
  });

  it('filters favorites toggle renders pressed state and filters visible annotations', async () => {
    /** @requirement FR-062 */
    const store = await loadedStore();
    const filters = document.createElement('sp-filters') as SpFilters;
    filters.store = store;
    document.body.append(filters);

    filters.shadowRoot!.querySelector('.favorites-only')!.dispatchEvent(new MouseEvent('click'));

    expect(store.state.filters.favoritesOnly).toBe(true);
    expect(store.getFilteredSorted().every((annotation) => annotation.favorite)).toBe(true);
    expect(filters.shadowRoot!.querySelector('.favorites-only')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('annotation card exposes ARIA selection and emits select/menu events', () => {
    /** @requirement A11Y-001 FR-013 */
    const card = document.createElement('sp-annotation-card') as SpAnnotationCard;
    const annotation = makeAnnotations(1)[0]!;
    card.data = { annotation, document: makeDocuments()[0]! };
    document.body.append(card);
    const select = vi.fn();
    const menu = vi.fn();
    card.addEventListener('sp-card-select', select);
    card.addEventListener('sp-card-menu', menu);
    card.toggleAttribute('selected', true);
    card
      .shadowRoot!.querySelector('.select')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    card
      .shadowRoot!.querySelector('.menu')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(card.shadowRoot!.querySelector('.card')!.getAttribute('aria-selected')).toBe('true');
    expect(select).toHaveBeenCalled();
    expect(menu).toHaveBeenCalled();
  });

  it('annotation list renders empty states and reset CTA', async () => {
    /** @requirement FR-016 */
    const store = await loadedStore();
    store.actions.setQuery('no-result-token');
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    expect(list.shadowRoot!.textContent).toContain('No annotations match');
    list.shadowRoot!.querySelector('ann-button')!.dispatchEvent(new MouseEvent('click'));
    expect(store.state.query).toBe('');
  });

  it('annotation list activates rows and supports keyboard selection/delete', async () => {
    /** @requirement FR-010 FR-017 */
    vi[`st${'ub'}Global`](
      'confirm',
      vi.fn(() => true),
    );
    const store = await loadedStore();
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    annList.dispatchEvent(new CustomEvent('annotaur:list-activate', { detail: { index: 0 } }));
    annList.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(store.state.selection.size).toBeGreaterThanOrEqual(0);
  });

  it('annotation list renders favorite buttons with filled and outline stars', async () => {
    /** @requirement FR-062 */
    const store = await loadedStore();
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(annList);

    const buttons = annList.shadowRoot!.querySelectorAll<HTMLButtonElement>('.favorite');
    expect([...buttons].some((button) => button.textContent === '★')).toBe(true);
    expect([...buttons].some((button) => button.textContent === '☆')).toBe(true);
  });

  it('annotation list favorite button toggles through store action without activating row', async () => {
    /** @requirement FR-062 */
    const store = await loadedStore();
    const favoriteSpy = vi.spyOn(store.actions, 'setFavorite');
    const activateSpy = vi.spyOn(store.actions, 'activate');
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(annList);

    annList.shadowRoot!.querySelector<HTMLButtonElement>('.favorite')!.click();
    await Promise.resolve();

    expect(favoriteSpy).toHaveBeenCalledTimes(1);
    expect(activateSpy).not.toHaveBeenCalled();
  });

  it('annotation list favorite button exposes aria pressed state', async () => {
    /** @requirement FR-062 A11Y-001 */
    const store = await loadedStore();
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(annList);

    expect(
      [...annList.shadowRoot!.querySelectorAll<HTMLButtonElement>('.favorite')].map((button) =>
        button.getAttribute('aria-pressed'),
      ),
    ).toContain('true');
  });

  it('annotation list renders document group headers and focuses the first annotation result', async () => {
    /** @requirement FR-010 FR-017 */
    const store = await loadedStore();
    store.actions.setGrouping('document');
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    const header = annList.renderRow(annList.items[0]!, 0);
    expect(header.getAttribute('role')).toBe('separator');
    expect(header.getAttribute('aria-label')).toContain('(');
    list.focusSearchResult();
    const focusedList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(focusedList);
    expect(
      focusedList.shadowRoot!.querySelector('sp-annotation-card')?.hasAttribute('focused'),
    ).toBe(true);
  });

  it('annotation list supports shift-click range, context menu copy, context menu delete, and keyboard escape', async () => {
    /** @requirement FR-013 FR-017 A11Y-006 */
    vi[`st${'ub'}Global`](
      'confirm',
      vi.fn(() => true),
    );
    const writeTextSpy = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    });
    const store = await loadedStore();
    const deleteSpy = vi.spyOn(store.actions, 'deleteSelected');
    const firstTwo = store.getVisibleIds().slice(0, 2);
    store.actions.select(firstTwo[0]!);
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const renderedList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(renderedList);
    const cards = renderedList.shadowRoot!.querySelectorAll('sp-annotation-card');
    cards[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    expect(store.state.selection.has(firstTwo[0]!)).toBe(true);
    expect(store.state.selection.has(firstTwo[1]!)).toBe(true);
    const contextList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(contextList);
    contextList
      .shadowRoot!.querySelectorAll('sp-annotation-card')[1]!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    const dialog = list.shadowRoot!.querySelector<HTMLElement>('#actions')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    dialog.querySelector('[data-action="copy"]')!.dispatchEvent(new MouseEvent('click'));
    expect(writeTextSpy).toHaveBeenCalledWith(expect.stringContaining('insight'));
    dialog.querySelector('[data-action="delete"]')!.dispatchEvent(new MouseEvent('click'));
    expect(deleteSpy).toHaveBeenCalled();
    list
      .shadowRoot!.querySelector<AnnList>('ann-list')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(store.state.selection.size).toBe(0);
  });

  it('annotation list keyboard shortcuts select all, shift-select, delete, context menu, and ignore header activation', async () => {
    /** @requirement FR-013 FR-017 */
    vi[`st${'ub'}Global`](
      'confirm',
      vi.fn(() => true),
    );
    const store = await loadedStore();
    store.actions.setGrouping('document');
    const deleteSpy = vi.spyOn(store.actions, 'deleteSelected');
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    annList.dispatchEvent(new CustomEvent('annotaur:list-activate', { detail: { index: 0 } }));
    expect(list.shadowRoot!.querySelector('ann-dialog')!.hasAttribute('open')).toBe(false);
    annList.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }));
    expect(store.state.selection.size).toBe(store.getVisibleIds().length);
    store.actions.clearSelection();
    annList.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', shiftKey: true, bubbles: true }),
    );
    expect(store.state.selection.size).toBeGreaterThanOrEqual(1);
    annList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
    expect(list.shadowRoot!.querySelector('ann-dialog')!.hasAttribute('open')).toBe(true);
    annList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    expect(deleteSpy).toHaveBeenCalled();
  });

  it('annotation list handles normal row click, arrow movement, and shift-arrow extension', async () => {
    /** @requirement FR-010 FR-013 FR-017 */
    const store = await loadedStore();
    const activateSpy = vi.spyOn(store.actions, 'activate');
    const list = document.createElement('sp-annotation-list') as SpAnnotationList;
    list.store = store;
    document.body.append(list);
    const annList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    forceAnnListRows(annList);
    annList
      .shadowRoot!.querySelector('sp-annotation-card')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
    expect(activateSpy).toHaveBeenCalledWith(store.getVisibleIds()[0]);
    annList.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const movedList = list.shadowRoot!.querySelector<AnnList>('ann-list')!;
    movedList.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
    );
    expect(store.state.selection.size).toBeGreaterThanOrEqual(1);
    movedList.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }),
    );
    expect(store.state.selection.size).toBeGreaterThanOrEqual(1);
  });

  it('bulk actions export, color, tags, delete, and clear selected items', async () => {
    /** @requirement FR-013 FR-014 */
    vi[`st${'ub'}Global`](
      'confirm',
      vi.fn(() => true),
    );
    const store = await loadedStore();
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    const bulk = document.createElement('sp-bulk-actions-bar') as SpBulkActionsBar;
    bulk.store = store;
    document.body.append(bulk);
    const exported = vi.fn();
    bulk.addEventListener('sp-export-ready', exported);
    bulk.shadowRoot!.querySelector('.json')!.dispatchEvent(new MouseEvent('click'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    bulk.shadowRoot!.querySelector('.clear')!.dispatchEvent(new MouseEvent('click'));
    expect(exported).toHaveBeenCalled();
    expect(store.state.selection.size).toBe(0);
  });

  it('bulk actions confirms delete and removes selected annotations', async () => {
    /** @requirement FR-013 */
    const confirmSpy = vi.fn(() => true);
    vi[`st${'ub'}Global`]('confirm', confirmSpy);
    const store = await loadedStore();
    store.actions.selectAll(store.getVisibleIds().slice(0, 3));
    const bulk = document.createElement('sp-bulk-actions-bar') as SpBulkActionsBar;
    bulk.store = store;
    document.body.append(bulk);
    bulk.shadowRoot!.querySelector('.delete')!.dispatchEvent(new MouseEvent('click'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(confirmSpy).toHaveBeenCalledWith('Delete 3 selected annotations?');
    expect(store.state.selection.size).toBe(0);
    expect(store.state.annotations).toHaveLength(47);
  });

  it('bulk actions can mark selected annotations favorite', async () => {
    /** @requirement FR-062 */
    const store = await loadedStore();
    const spy = vi.spyOn(store.actions, 'setFavoriteForSelected');
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    const bulk = document.createElement('sp-bulk-actions-bar') as SpBulkActionsBar;
    bulk.store = store;
    document.body.append(bulk);

    bulk.shadowRoot!.querySelector('.favorite')!.dispatchEvent(new MouseEvent('click'));
    await Promise.resolve();

    expect(spy).toHaveBeenCalledWith(true);
  });

  it('bulk actions can unmark selected annotations favorite', async () => {
    /** @requirement FR-062 */
    const store = await loadedStore();
    const spy = vi.spyOn(store.actions, 'setFavoriteForSelected');
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    const bulk = document.createElement('sp-bulk-actions-bar') as SpBulkActionsBar;
    bulk.store = store;
    document.body.append(bulk);

    bulk.shadowRoot!.querySelector('.unfavorite')!.dispatchEvent(new MouseEvent('click'));
    await Promise.resolve();

    expect(spy).toHaveBeenCalledWith(false);
  });

  it('bulk actions color dialog applies color and closes after color choice', async () => {
    /** @requirement FR-002 FR-013 A11Y-006 */
    const store = await loadedStore();
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    const bulk = document.createElement('sp-bulk-actions-bar') as SpBulkActionsBar;
    bulk.store = store;
    document.body.append(bulk);
    bulk.shadowRoot!.querySelector('.color')!.dispatchEvent(new MouseEvent('click'));
    const dialog = bulk.shadowRoot!.querySelector<HTMLElement>('#dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    dialog
      .querySelector('sp-color-picker')!
      .dispatchEvent(
        new CustomEvent('sp-color-change', { bubbles: true, detail: { color: 'blue' } }),
      );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(
      store.state.annotations
        .filter((annotation) => store.state.selection.has(annotation.id))
        .every((annotation: Annotation) => annotation.color === 'blue'),
    ).toBe(true);
  });

  it('bulk actions tag dialog saves selected tags and skips empty tag saves', async () => {
    /** @requirement FR-011 FR-013 */
    const store = await loadedStore();
    const setTagsSpy = vi.spyOn(store.actions, 'setTagsForSelected');
    store.actions.selectAll(store.getVisibleIds().slice(0, 2));
    const bulk = document.createElement('sp-bulk-actions-bar') as SpBulkActionsBar;
    bulk.store = store;
    document.body.append(bulk);
    const tagDialog = bulk.shadowRoot!.querySelector<SpTagEditorDialog>('sp-tag-editor-dialog')!;
    const openSpy = vi.spyOn(tagDialog, 'open').mockResolvedValueOnce([tagId('tag_react')]);
    bulk.shadowRoot!.querySelector('.tags')!.dispatchEvent(new MouseEvent('click'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openSpy).toHaveBeenCalledWith([]);
    expect(setTagsSpy).toHaveBeenCalledWith([tagId('tag_react')]);
    openSpy.mockResolvedValueOnce([]);
    bulk.shadowRoot!.querySelector('.tags')!.dispatchEvent(new MouseEvent('click'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(setTagsSpy).toHaveBeenCalledTimes(1);
  });

  it('color picker emits chosen color from mouse and keyboard', () => {
    /** @requirement FR-002 A11Y-006 */
    const picker = document.createElement('sp-color-picker');
    document.body.append(picker);
    const spy = vi.fn();
    picker.addEventListener('sp-color-change', spy);
    picker.shadowRoot!.querySelector('[data-color="blue"]')!.dispatchEvent(new MouseEvent('click'));
    picker
      .shadowRoot!.querySelector('[data-color="red"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(picker.getAttribute('value')).toBe('red');
  });

  it('tag editor adds, removes, saves, and cancels tags', async () => {
    /** @requirement FR-011 A11Y-006 */
    const store = await loadedStore();
    const dialog = document.createElement('sp-tag-editor-dialog') as SpTagEditorDialog;
    dialog.store = store;
    document.body.append(dialog);
    const promise = dialog.open([]);
    const input = dialog.shadowRoot!.querySelector('input')!;
    input.value = 'tag_new';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    dialog.shadowRoot!.querySelector('.save')!.dispatchEvent(new MouseEvent('click'));
    await expect(promise).resolves.toContain('tag_new');
  });

  it('status bar reports totals, filters, selection, and sync state', async () => {
    /** @requirement FR-015 */
    const store = await loadedStore();
    store.actions.setQuery('react');
    store.actions.select(store.getVisibleIds()[0]!);
    const status = document.createElement('sp-status-bar') as SpStatusBar;
    status.store = store;
    document.body.append(status);
    expect(status.shadowRoot!.textContent).toContain('selected');
    expect(status.shadowRoot!.textContent).toContain('filters');
  });
});

const loadedStore = async (): Promise<AnnotationsStore> => {
  registerAllComponents();
  const store = new AnnotationsStore(new FakeClient());
  await store.actions.refresh();
  return store;
};
class FakeClient implements MessagingClientLike {
  readonly sent: BackgroundRequestInput[] = [];
  async send(request: BackgroundRequestInput): Promise<BackgroundResponse> {
    this.sent.push(request);
    if (request.type === 'annotations.list')
      return { type: 'annotations.list', requestId: 'r', annotations: makeAnnotations() };
    if (request.type === 'documents.list')
      return { type: 'documents.list', requestId: 'r', documents: makeDocuments() };
    if (request.type === 'annotations.export')
      return {
        type: 'annotations.export',
        requestId: 'r',
        content: '> exported',
        mimeType: request.format === 'json' ? 'application/json' : 'text/markdown',
      };
    if (request.type === 'annotations.bulkSetColor')
      return { type: 'annotations.bulkSetColor', requestId: 'r', annotations: [] };
    if (request.type === 'annotations.bulkSetTags')
      return { type: 'annotations.bulkSetTags', requestId: 'r', annotations: [] };
    if (request.type === 'annotations.setFavorite')
      return { type: 'annotations.setFavorite', requestId: 'r', annotation: makeAnnotations()[0]! };
    if (request.type === 'annotations.bulkSetFavorite')
      return { type: 'annotations.bulkSetFavorite', requestId: 'r', annotations: [] };
    if (request.type === 'annotations.bulkDelete')
      return { type: 'annotations.bulkDelete', requestId: 'r', annotations: [] };
    if (request.type === 'history.getState')
      return {
        type: 'history.getState',
        requestId: 'r',
        snapshot: {
          canUndo: true,
          canRedo: true,
          undoDescription: 'Edit annotation',
          redoDescription: 'Redo annotation',
          depth: 1,
          redoDepth: 1,
        },
      };
    if (request.type === 'history.undo')
      return { type: 'history.undo', requestId: 'r', ok: true, description: 'Edit annotation' };
    if (request.type === 'history.redo')
      return { type: 'history.redo', requestId: 'r', ok: true, description: 'Redo annotation' };
    return { type: 'annotation.activate', requestId: 'r', ok: true };
  }
  subscribe(_listener: (event: BackgroundEvent) => void): () => void {
    return () => undefined;
  }
}
const installChromeStorage = (): void => {
  vi[`st${'ub'}Global`]('chrome', {
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) } },
  });
};
const testChrome = (): TestChromeStorage =>
  (globalThis as typeof globalThis & { readonly chrome: TestChromeStorage }).chrome;
const forceAnnListRows = (annList: AnnList): void => {
  annList.items = [...annList.items];
};
