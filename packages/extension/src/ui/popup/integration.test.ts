import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundResponse } from '@shared/index.js';
import { mountPopup } from './controller/popup-controller.js';
import { PopupStore, type BackgroundRequestInput } from './data/popup-store.js';
import { popupRecentAnnotations } from './__fixtures__/popup-fixtures.js';

const createStore = (fail = false) => {
  const send = vi.fn(async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
    if (fail) throw new Error('popup failed');
    if (request.type === 'annotations.list')
      return { type: 'annotations.list', requestId: 'r', annotations: popupRecentAnnotations(6) };
    if (request.type === 'selection.probe')
      return { type: 'selection.probe', requestId: 'r', hasSelection: true, snippet: 'selected' };
    if (request.type === 'sidepanel.toggle')
      return { type: 'sidepanel.toggle', requestId: 'r', open: true };
    if (request.type === 'sidepanel.openWithFocus')
      return { type: 'sidepanel.openWithFocus', requestId: 'r', open: true };
    if (request.type === 'annotation.activate')
      return { type: 'annotation.activate', requestId: 'r', ok: true };
    return { type: 'selection.annotate', requestId: 'r', ok: true };
  });
  return { store: new PopupStore({ send }), send };
};

beforeEach(() => {
  document.body.replaceChildren();
});

describe('popup integration', () => {
  it('mounts full popup and renders stats after refresh', async () => {
    const { store } = createStore();
    const handle = await mountPopup(document.body, store);
    await Promise.resolve();
    expect(handle.root.classList.contains('annotaur-popup')).toBe(true);
    expect(handle.root.querySelector('pp-stats')?.shadowRoot?.textContent).toContain('Total');
  });

  it('renders only five recent rows in the full popup', async () => {
    const { store } = createStore();
    const handle = await mountPopup(document.body, store);
    await Promise.resolve();
    expect(
      handle.root.querySelector('pp-recent-list')?.shadowRoot?.querySelectorAll('button[data-id]'),
    ).toHaveLength(5);
    expect(handle.root.getAttribute('aria-busy')).toBe('false');
  });

  it('clicking a recent row activates annotation and closes the popup', async () => {
    const { store, send } = createStore();
    const closeSpy = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    const handle = await mountPopup(document.body, store);
    await Promise.resolve();
    handle.root
      .querySelector('pp-recent-list')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('button[data-id]')
      ?.click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledWith({
      type: 'annotation.activate',
      id: store.state.recent[0]!.id,
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('open side panel action sends the correct background message', async () => {
    const { store, send } = createStore();
    const handle = await mountPopup(document.body, store);
    await Promise.resolve();
    handle.root
      .querySelector('pp-quick-actions')
      ?.shadowRoot?.querySelector('.panel')
      ?.dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    expect(send).toHaveBeenCalledWith({ type: 'sidepanel.toggle' });
    expect(store.state.sidePanelOpen).toBe(true);
  });

  it('switches from home to global search and back', async () => {
    const { store } = createStore();
    const handle = await mountPopup(document.body, store);
    await Promise.resolve();

    handle.root
      .querySelector('pp-quick-actions')
      ?.shadowRoot?.querySelector('.global')
      ?.dispatchEvent(new CustomEvent('annotaur:button-click'));
    expect(handle.root.querySelector('pp-global-search')).not.toBeNull();
    handle.root
      .querySelector('pp-global-search')
      ?.shadowRoot?.querySelector('.back')
      ?.dispatchEvent(new CustomEvent('annotaur:button-click'));
    expect(handle.root.querySelector('pp-recent-list')).not.toBeNull();
  });

  it('applies persisted theme from the loader', async () => {
    const { store } = createStore();
    await mountPopup(document.body, store, () => Promise.resolve('dark'));
    expect(document.documentElement.getAttribute('data-annotaur-theme')).toBe('dark');
    expect(document.getElementById('annotaur-popup-root')).not.toBeNull();
  });

  it('renders error feedback when messaging fails', async () => {
    const { store } = createStore(true);
    const handle = await mountPopup(document.body, store);
    await Promise.resolve();
    await Promise.resolve();
    expect(store.state.error).toBe('popup failed');
    expect(handle.root.getAttribute('aria-busy')).toBe('false');
  });

  it('relays component toast events and disposes the shell', async () => {
    const { store } = createStore();
    const handle = await mountPopup(document.body, store);
    handle.root.dispatchEvent(
      new CustomEvent('annotaur:toast', {
        detail: { message: 'hello', variant: 'success' },
        bubbles: true,
      }),
    );
    expect(document.querySelector('ann-toast-host')?.shadowRoot?.textContent).toContain('hello');
    handle.dispose();
    expect(document.getElementById('annotaur-popup-root')).toBeNull();
  });
});
