import { afterEach, describe, expect, it, vi } from 'vitest';

import { LiveRegion } from '../a11y/live-region.js';
import './ann-dialog.js';
import { AnnDialog } from './ann-dialog.js';
import './ann-list.js';
import { AnnList, type AnnListItem } from './ann-list.js';
import './ann-tabs.js';
import './ann-toast-host.js';
import { AnnToastHost } from './ann-toast-host.js';
import './ann-toast.js';
import { AnnToast } from './ann-toast.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );
};

const items = (count: number): AnnListItem[] =>
  Array.from({ length: count }, (_, index) => ({ id: String(index), label: `Item ${index}` }));

describe('ann-toast', () => {
  it('applies variant class and role', () => {
    const toast = new AnnToast();
    toast.setAttribute('variant', 'error');
    document.body.append(toast);
    expect(toast.shadowRoot!.querySelector('.toast')!.classList.contains('error')).toBe(true);
    expect(toast.shadowRoot!.querySelector('.toast')!.getAttribute('role')).toBe('alert');
  });
  it('auto-dismisses after timeout and removes itself', () => {
    vi.useFakeTimers();
    const toast = new AnnToast();
    const listener = vi.fn();
    toast.setAttribute('auto-dismiss-ms', '25');
    toast.addEventListener('annotaur:toast-dismiss', listener);
    document.body.append(toast);
    vi.advanceTimersByTime(300);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(toast.isConnected).toBe(false);
  });
  it('sticky zero timeout does not auto-dismiss', () => {
    vi.useFakeTimers();
    const toast = new AnnToast();
    toast.setAttribute('auto-dismiss-ms', '0');
    document.body.append(toast);
    vi.advanceTimersByTime(6000);
    expect(toast.isConnected).toBe(true);
  });
  it('close button dismisses', () => {
    const toast = new AnnToast();
    const listener = vi.fn();
    toast.addEventListener('annotaur:toast-dismiss', listener);
    document.body.append(toast);
    toast.shadowRoot!.querySelector('button')!.click();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(toast.hasAttribute('closing')).toBe(true);
  });
  it('transition end removes closing toast', () => {
    const toast = new AnnToast();
    document.body.append(toast);
    toast.dismiss();
    toast.dispatchEvent(new Event('transitionend'));
    expect(toast.isConnected).toBe(false);
  });
  it('ignores repeated dismiss calls', () => {
    const toast = new AnnToast();
    const listener = vi.fn();
    toast.addEventListener('annotaur:toast-dismiss', listener);
    document.body.append(toast);
    toast.dismiss();
    toast.dismiss();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('ann-toast-host', () => {
  it('show enqueues and renders a toast', () => {
    const host = new AnnToastHost(new LiveRegion());
    document.body.append(host);
    host.show({ message: 'Saved', autoDismissMs: 0 });
    expect(host.shadowRoot!.querySelectorAll('ann-toast')).toHaveLength(1);
    expect(host.shadowRoot!.querySelector('ann-toast')!.textContent).toBe('Saved');
  });
  it('enforces max five visible and reveals queued item after dismissal', () => {
    const host = new AnnToastHost(new LiveRegion());
    document.body.append(host);
    for (let index = 0; index < 6; index++) host.show({ message: `T${index}`, autoDismissMs: 0 });
    expect(host.shadowRoot!.querySelectorAll('ann-toast')).toHaveLength(5);
    host
      .shadowRoot!.querySelector('ann-toast')!
      .dispatchEvent(new CustomEvent('annotaur:toast-dismiss', { bubbles: true, composed: true }));
    expect(host.shadowRoot!.querySelectorAll('ann-toast')).toHaveLength(6);
  });
  it('announces polite and assertive priorities', () => {
    const region = new LiveRegion();
    const announce = vi.spyOn(region, 'announce');
    const host = new AnnToastHost(region);
    document.body.append(host);
    host.show({ message: 'One', priority: 'polite' });
    host.show({ message: 'Two', priority: 'assertive' });
    expect(announce).toHaveBeenNthCalledWith(1, 'One', 'polite');
    expect(announce).toHaveBeenNthCalledWith(2, 'Two', 'assertive');
  });
  it('dismiss handle removes queued item before it renders', () => {
    const host = new AnnToastHost(new LiveRegion());
    document.body.append(host);
    for (let index = 0; index < 5; index++) host.show({ message: `T${index}`, autoDismissMs: 0 });
    const handle = host.show({ message: 'Queued', autoDismissMs: 0 });
    handle.dismiss();
    host
      .shadowRoot!.querySelector('ann-toast')!
      .dispatchEvent(new CustomEvent('annotaur:toast-dismiss', { bubbles: true, composed: true }));
    expect(
      Array.from(host.shadowRoot!.querySelectorAll('ann-toast')).map((toast) => toast.textContent),
    ).not.toContain('Queued');
  });
  it('dismiss handle closes visible toast', () => {
    const host = new AnnToastHost(new LiveRegion());
    document.body.append(host);
    const handle = host.show({ message: 'Visible', autoDismissMs: 0 });
    const toast = host.shadowRoot!.querySelector('ann-toast')!;
    handle.dismiss();
    expect(toast.hasAttribute('closing')).toBe(true);
  });
  it('uses default info variant', () => {
    const host = new AnnToastHost(new LiveRegion());
    document.body.append(host);
    host.show({ message: 'Info', autoDismissMs: 0 });
    expect(host.shadowRoot!.querySelector('ann-toast')!.getAttribute('variant')).toBe('info');
  });
});

describe('ann-dialog', () => {
  it('open promise resolves on close with reason', async () => {
    const dialog = new AnnDialog();
    document.body.append(dialog);
    const result = dialog.open();
    dialog.close('close');
    await expect(result).resolves.toEqual({ reason: 'close' });
  });
  it('Escape resolves with escape when dismissable', async () => {
    const dialog = new AnnDialog();
    document.body.append(dialog);
    const result = dialog.open();
    press(dialog, 'Escape');
    await expect(result).resolves.toEqual({ reason: 'escape' });
  });
  it('backdrop click resolves with backdrop by default', async () => {
    const dialog = new AnnDialog();
    document.body.append(dialog);
    const result = dialog.open();
    dialog
      .shadowRoot!.querySelector('.backdrop')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await expect(result).resolves.toEqual({ reason: 'backdrop' });
  });
  it('non-dismissable blocks Escape and backdrop', () => {
    const dialog = new AnnDialog();
    dialog.setAttribute('dismissable', 'false');
    document.body.append(dialog);
    void dialog.open();
    press(dialog, 'Escape');
    dialog
      .shadowRoot!.querySelector('.backdrop')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(dialog.hasAttribute('open')).toBe(true);
    dialog.close();
  });
  it('focus traps inside and restores previous focus', () => {
    const prior = document.createElement('button');
    const dialog = new AnnDialog();
    dialog.innerHTML = '<button slot="body">Inside</button><button slot="footer">Last</button>';
    document.body.append(prior, dialog);
    prior.focus();
    void dialog.open();
    expect(dialog.shadowRoot!.activeElement).not.toBeNull();
    dialog.close();
    expect(document.activeElement).toBe(prior);
  });
  it('dispatches composed close event', () => {
    const dialog = new AnnDialog();
    const listener = vi.fn();
    document.body.append(dialog);
    document.body.addEventListener('annotaur:dialog-close', listener);
    void dialog.open();
    dialog.close('close');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('ann-tabs', () => {
  const makeTabs = (): HTMLElement => {
    const tabs = document.createElement('ann-tabs');
    tabs.innerHTML =
      '<ann-tab label="One">Panel 1</ann-tab><ann-tab label="Two">Panel 2</ann-tab><ann-tab label="Three">Panel 3</ann-tab>';
    document.body.append(tabs);
    return tabs;
  };
  it('clicking a tab selects it', () => {
    const tabs = makeTabs();
    tabs.shadowRoot!.querySelectorAll('button')[1]!.click();
    expect(tabs.shadowRoot!.querySelectorAll('button')[1]!.getAttribute('aria-selected')).toBe(
      'true',
    );
  });
  it('arrow keys move selection horizontally', () => {
    const tabs = makeTabs();
    press(tabs.shadowRoot!.querySelector('[role="tablist"]')!, 'ArrowRight');
    expect(tabs.shadowRoot!.querySelectorAll('button')[1]!.getAttribute('aria-selected')).toBe(
      'true',
    );
  });
  it('vertical orientation uses Up and Down', () => {
    const tabs = makeTabs();
    tabs.setAttribute('orientation', 'vertical');
    press(tabs.shadowRoot!.querySelector('[role="tablist"]')!, 'ArrowDown');
    expect(tabs.shadowRoot!.querySelectorAll('button')[1]!.getAttribute('aria-selected')).toBe(
      'true',
    );
  });
  it('Home and End jump to boundaries', () => {
    const tabs = makeTabs();
    const list = tabs.shadowRoot!.querySelector('[role="tablist"]')!;
    press(list, 'End');
    expect(tabs.shadowRoot!.querySelectorAll('button')[2]!.getAttribute('aria-selected')).toBe(
      'true',
    );
    press(list, 'Home');
    expect(tabs.shadowRoot!.querySelectorAll('button')[0]!.getAttribute('aria-selected')).toBe(
      'true',
    );
  });
  it('tabpanel hidden state follows selection', () => {
    const tabs = makeTabs();
    tabs.shadowRoot!.querySelectorAll('button')[2]!.click();
    expect(tabs.shadowRoot!.querySelectorAll('[role="tabpanel"]')[0]!.hasAttribute('hidden')).toBe(
      true,
    );
    expect(tabs.shadowRoot!.querySelectorAll('[role="tabpanel"]')[2]!.hasAttribute('hidden')).toBe(
      false,
    );
  });
  it('default-selected chooses initial tab', () => {
    const tabs = document.createElement('ann-tabs');
    tabs.setAttribute('default-selected', '1');
    tabs.innerHTML = '<ann-tab label="One">One</ann-tab><ann-tab label="Two">Two</ann-tab>';
    document.body.append(tabs);
    expect(tabs.shadowRoot!.querySelectorAll('button')[1]!.getAttribute('aria-selected')).toBe(
      'true',
    );
  });
});

describe('ann-list', () => {
  it('virtualizes 200 items to viewport-sized rows', () => {
    const list = new AnnList();
    list.setAttribute('row-height', '32');
    document.body.append(list);
    list.items = items(200);
    expect(list.shadowRoot!.querySelectorAll('.row').length).toBeLessThan(200);
  });
  it('scroll updates rendered window', () => {
    const list = new AnnList();
    list.setAttribute('row-height', '32');
    document.body.append(list);
    list.items = items(200);
    const viewport = list.shadowRoot!.querySelector<HTMLElement>('.viewport')!;
    viewport.scrollTop = 320;
    viewport.dispatchEvent(new Event('scroll'));
    expect(list.shadowRoot!.querySelector('.row')!.textContent).toContain('Item 10');
  });
  it('renders all 50 items without virtualization', () => {
    const list = new AnnList();
    document.body.append(list);
    list.items = items(50);
    expect(list.shadowRoot!.querySelectorAll('.row')).toHaveLength(50);
  });
  it('Arrow Down moves focus and roving tabindex', () => {
    const list = new AnnList();
    document.body.append(list);
    list.items = items(50);
    press(list.shadowRoot!.querySelector('.viewport')!, 'ArrowDown');
    expect((list.shadowRoot!.querySelectorAll('.row')[1] as HTMLElement).tabIndex).toBe(0);
  });
  it('Home, End, and Arrow Up navigate list boundaries', () => {
    const list = new AnnList();
    document.body.append(list);
    list.items = items(5);
    const viewport = list.shadowRoot!.querySelector('.viewport')!;
    press(viewport, 'End');
    expect((list.shadowRoot!.querySelectorAll('.row')[4] as HTMLElement).tabIndex).toBe(0);
    press(viewport, 'ArrowUp');
    expect((list.shadowRoot!.querySelectorAll('.row')[3] as HTMLElement).tabIndex).toBe(0);
    press(viewport, 'Home');
    expect((list.shadowRoot!.querySelectorAll('.row')[0] as HTMLElement).tabIndex).toBe(0);
  });
  it('renderRow override is applied', () => {
    const list = new AnnList();
    list.renderRow = (item) => {
      const row = document.createElement('button');
      row.textContent = `Custom ${item.label}`;
      return row;
    };
    document.body.append(list);
    list.items = items(2);
    expect(list.shadowRoot!.querySelector('.row')!.tagName).toBe('BUTTON');
    expect(list.shadowRoot!.querySelector('.row')!.textContent).toContain('Custom');
  });
  it('Enter dispatches activate with item detail', () => {
    const list = new AnnList();
    const listener = vi.fn();
    list.addEventListener('annotaur:list-activate', listener);
    document.body.append(list);
    list.items = items(3);
    press(list.shadowRoot!.querySelector('.viewport')!, 'Enter');
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { item: { id: '0', label: 'Item 0' }, index: 0 } }),
    );
  });
});
