import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundEvent, BackgroundResponse, Iso8601 } from '@shared/index.js';
import { registerAllComponents } from '@/ui/shell/index.js';
import { PopupStore, type BackgroundRequestInput } from '../data/popup-store.js';
import { popupRecentAnnotations } from '../__fixtures__/popup-fixtures.js';
import type { PpHeader } from './pp-header.js';
import type { PpStats } from './pp-stats.js';
import type { PpQuickActions } from './pp-quick-actions.js';
import type { PpRecentList } from './pp-recent-list.js';
import type { PpFooter } from './pp-footer.js';
import './index.js';

const defaultSend = async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
  if (request.type === 'annotations.list')
    return { type: 'annotations.list', requestId: 'r', annotations: popupRecentAnnotations(6) };
  if (request.type === 'selection.probe')
    return {
      type: 'selection.probe',
      requestId: 'r',
      hasSelection: true,
      snippet: 'selected text',
    };
  if (request.type === 'sidepanel.toggle')
    return { type: 'sidepanel.toggle', requestId: 'r', open: true };
  if (request.type === 'sidepanel.openWithFocus')
    return { type: 'sidepanel.openWithFocus', requestId: 'r', open: true };
  if (request.type === 'selection.annotate')
    return { type: 'selection.annotate', requestId: 'r', ok: true };
  if (request.type === 'annotation.activate')
    return { type: 'annotation.activate', requestId: 'r', ok: true };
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
  return { type: 'ping', requestId: 'r', ok: true, version: 'test' };
};
const send = vi.fn(defaultSend);

const store = () => new PopupStore({ send });
const append = <ElementType extends HTMLElement>(name: string): ElementType => {
  const element = document.createElement(name) as ElementType;
  document.body.append(element);
  return element;
};

beforeEach(() => {
  registerAllComponents();
  send.mockReset();
  send.mockImplementation(defaultSend);
  document.body.replaceChildren();
});

describe('popup components', () => {
  it('header renders title, ARIA status, and opens options', async () => {
    const openOptionsPage = vi.fn(async () => undefined);
    const component = append<PpHeader>('pp-header');
    component.store = new PopupStore({ send }, { runtime: { openOptionsPage } });
    const text = component.shadowRoot!.textContent ?? '';
    component
      .shadowRoot!.querySelector('ann-button')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    expect(text).toContain('Annotaur');
    expect(component.shadowRoot!.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe(
      'polite',
    );
    expect(openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it('header renders syncing and error variants from events', async () => {
    const component = append<PpHeader>('pp-header');
    const listeners = new Set<(event: BackgroundEvent) => void>();
    component.store = new PopupStore({
      send,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    listeners.forEach((listener) => listener({ type: 'sync.statusChanged', state: 'syncing' }));
    expect(component.shadowRoot!.querySelector('.pill')?.textContent).toContain('Syncing');
    listeners.forEach((listener) =>
      listener({ type: 'sync.statusChanged', state: 'error', error: 'offline' }),
    );
    expect(component.shadowRoot!.querySelector('.pill')?.classList.contains('error')).toBe(true);
  });

  it('header describes synced state and supports Alt+O keyboard options access', async () => {
    const openOptionsPage = vi.fn(async () => undefined);
    const component = append<PpHeader>('pp-header');
    const listeners = new Set<(event: BackgroundEvent) => void>();
    component.store = new PopupStore(
      {
        send,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
      { runtime: { openOptionsPage } },
    );
    listeners.forEach((listener) =>
      listener({
        type: 'sync.statusChanged',
        state: 'idle',
        lastSyncedAt: '2026-05-07T00:00:00.000Z' as Iso8601,
      }),
    );
    component
      .shadowRoot!.querySelector('ann-button')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', altKey: true }));
    expect(component.shadowRoot!.querySelector('.pill')?.textContent).toContain('Synced');
    expect(openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it('stats renders three numbers, six color segments, and expandable details', async () => {
    const component = append<PpStats>('pp-stats');
    const popup = store();
    component.store = popup;
    await popup.actions.refresh();
    component.shadowRoot!.querySelector<HTMLButtonElement>('.details')!.click();
    expect(component.shadowRoot!.querySelectorAll('article')).toHaveLength(3);
    expect(component.shadowRoot!.querySelectorAll('ann-color-chip')).toHaveLength(6);
    expect(component.shadowRoot!.querySelector('dl')).not.toBeNull();
  });

  it('quick actions probes selection, disables appropriately, and sends actions', async () => {
    const component = append<PpQuickActions>('pp-quick-actions');
    const popup = store();
    component.store = popup;
    await Promise.resolve();
    await Promise.resolve();
    component
      .shadowRoot!.querySelector('.annotate')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.panel')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.search')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component
      .shadowRoot!.querySelector('.global')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    await Promise.resolve();
    expect(component.shadowRoot!.textContent).toContain('selected text');
    expect(send).toHaveBeenCalledWith({ type: 'selection.annotate' });
    expect(send).toHaveBeenCalledWith({ type: 'sidepanel.openWithFocus' });
    expect(popup.state.view).toBe('global-search');
  });

  it('quick actions render undo and redo controls and announce results', async () => {
    /** @requirement FR-131 A11Y-001 */
    const component = append<PpQuickActions>('pp-quick-actions');
    const popup = store();
    component.store = popup;
    await Promise.resolve();
    await Promise.resolve();
    expect(component.shadowRoot!.querySelector('.undo')?.getAttribute('title')).toBe(
      'Edit annotation',
    );

    component
      .shadowRoot!.querySelector('.undo')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    await Promise.resolve();

    expect(send).toHaveBeenCalledWith({ type: 'history.undo' });
    expect(component.shadowRoot!.querySelector('.status')?.textContent).toContain(
      'Undid: Edit annotation',
    );
  });

  it('quick actions emits a toast when an action fails', async () => {
    send.mockImplementation(
      async (request: BackgroundRequestInput): Promise<BackgroundResponse> => {
        if (request.type === 'selection.probe')
          return { type: 'selection.probe', requestId: 'r', hasSelection: true };
        if (request.type === 'sidepanel.toggle') throw new Error('panel failed');
        return defaultSend(request);
      },
    );
    const component = append<PpQuickActions>('pp-quick-actions');
    const popup = new PopupStore({ send });
    const toast = vi.fn();
    component.addEventListener('annotaur:toast', toast);
    component.store = popup;
    await Promise.resolve();
    component
      .shadowRoot!.querySelector('.panel')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(component.shadowRoot!.textContent).toContain('panel failed');
  });

  it('recent list renders five rows and activates clicked annotation', async () => {
    const component = append<PpRecentList>('pp-recent-list');
    const popup = store();
    component.store = popup;
    await popup.actions.refresh();
    const closeSpy = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    component.shadowRoot!.querySelector<HTMLButtonElement>('button[data-id]')!.click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(component.shadowRoot!.querySelectorAll('button[data-id]')).toHaveLength(5);
    expect(send).toHaveBeenCalledWith({
      type: 'annotation.activate',
      id: popup.state.recent[0]!.id,
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('recent list shows favorite stars beside favorited entries', async () => {
    const component = append<PpRecentList>('pp-recent-list');
    const popup = store();
    component.store = popup;
    await popup.actions.refresh();

    expect(component.shadowRoot!.querySelector('.favorite')?.textContent).toBe('★');
  });

  it('recent list supports keyboard focus movement and empty state', async () => {
    const component = append<PpRecentList>('pp-recent-list');
    const popup = store();
    component.store = popup;
    await popup.actions.refresh();
    const first = component.shadowRoot!.querySelector<HTMLButtonElement>('button[data-id]')!;
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    component
      .shadowRoot!.querySelectorAll<HTMLButtonElement>('button[data-id]')[1]
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    const buttons = component.shadowRoot!.querySelectorAll('button[data-id]');
    expect(buttons[buttons.length - 1]?.getAttribute('tabindex')).toBe('0');
    const empty = append<PpRecentList>('pp-recent-list');
    empty.store = new PopupStore({
      send: vi.fn(
        async (): Promise<BackgroundResponse> => ({
          type: 'annotations.list',
          requestId: 'r',
          annotations: [],
        }),
      ),
    });
    expect(empty.shadowRoot!.querySelector('ann-empty-state')).not.toBeNull();
  });

  it('recent list formats older relative times and activates from keyboard', async () => {
    const component = append<PpRecentList>('pp-recent-list');
    const popup = store();
    component.store = popup;
    await popup.actions.refresh();
    const button = component.shadowRoot!.querySelector<HTMLButtonElement>('button[data-id]')!;
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(component.shadowRoot!.querySelector('time')?.getAttribute('datetime')).toContain('2026');
    expect(send).toHaveBeenCalledWith({
      type: 'annotation.activate',
      id: popup.state.recent[0]!.id,
    });
  });

  it('footer opens all annotations and toggles keyboard help', async () => {
    const component = append<PpFooter>('pp-footer');
    component.store = store();
    const toggle = vi.fn();
    component.addEventListener('annotaur:footer-help-toggle', toggle);
    component
      .shadowRoot!.querySelector('.all')!
      .dispatchEvent(new CustomEvent('annotaur:button-click'));
    component.shadowRoot!.querySelector<HTMLButtonElement>('.keys')!.click();
    await Promise.resolve();
    expect(send).toHaveBeenCalledWith({ type: 'sidepanel.openWithFocus' });
    expect(component.shadowRoot!.querySelector('#keyboard-help')).not.toBeNull();
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});
