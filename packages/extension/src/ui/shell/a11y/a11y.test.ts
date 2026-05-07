import { afterEach, describe, expect, it, vi } from 'vitest';

import { FocusTrap } from './focus-trap.js';
import { arrowKeyRovingTabindex, onArrowKeys, onEnter, onEscape } from './keyboard.js';
import { LiveRegion } from './live-region.js';
import { VISUALLY_HIDDEN_CSS, injectVisuallyHidden } from './visually-hidden.js';

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

const microtask = async (): Promise<void> => Promise.resolve();

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
});

describe('visually hidden utilities', () => {
  it('injects styles idempotently', () => {
    injectVisuallyHidden();
    injectVisuallyHidden();
    expect(document.querySelectorAll('#annotaur-visually-hidden')).toHaveLength(1);
    expect(document.getElementById('annotaur-visually-hidden')?.textContent).toBe(
      VISUALLY_HIDDEN_CSS,
    );
  });

  it('contains layout hiding rules while preserving accessibility tree text', () => {
    expect(VISUALLY_HIDDEN_CSS).toContain('position: absolute');
    expect(VISUALLY_HIDDEN_CSS).toContain('width: 1px');
    expect(VISUALLY_HIDDEN_CSS).toContain('clip-path: inset(50%)');
    expect(VISUALLY_HIDDEN_CSS).toContain('white-space: nowrap');
  });
});

describe('LiveRegion', () => {
  it('announces text after a microtask', async () => {
    const region = new LiveRegion();
    region.announce('Saved');
    expect(region.element.textContent).toBe('');
    await microtask();
    expect(region.element.textContent).toBe('Saved');
    expect(region.element.getAttribute('aria-live')).toBe('polite');
  });

  it('temporarily uses assertive priority', async () => {
    const region = new LiveRegion();
    region.announce('Failed', 'assertive');
    expect(region.element.getAttribute('aria-live')).toBe('assertive');
    await microtask();
    expect(region.element.textContent).toBe('Failed');
    await microtask();
    expect(region.element.getAttribute('aria-live')).toBe('polite');
  });

  it('disposes and lets the last queued announce win', async () => {
    const region = new LiveRegion();
    region.announce('First');
    region.announce('Second');
    await microtask();
    expect(region.element.textContent).toBe('Second');
    region.dispose();
    expect(region.element.isConnected).toBe(false);
  });
});

describe('keyboard helpers', () => {
  it('fires Enter and Escape handlers only for matching keys and cleans up', () => {
    const target = document.createElement('button');
    const enter = vi.fn();
    const escape = vi.fn();
    const cleanupEnter = onEnter(target, enter);
    const cleanupEscape = onEscape(target, escape);
    press(target, 'Space');
    expect(enter).not.toHaveBeenCalled();
    const enterEvent = press(target, 'Enter');
    expect(enterEvent.defaultPrevented).toBe(true);
    expect(enter).toHaveBeenCalledTimes(1);
    press(target, 'Escape');
    expect(escape).toHaveBeenCalledTimes(1);
    cleanupEnter();
    cleanupEscape();
    press(target, 'Enter');
    expect(enter).toHaveBeenCalledTimes(1);
  });

  it('handles arrow keys and prevents default', () => {
    const target = document.createElement('div');
    const onDown = vi.fn();
    const cleanup = onArrowKeys(target, { onDown });
    const ignored = press(target, 'Home');
    expect(ignored.defaultPrevented).toBe(false);
    const down = press(target, 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(onDown).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('moves roving tabindex with arrows, Home, End, and cleanup', () => {
    const container = document.createElement('div');
    container.innerHTML = '<button>A</button><button>B</button><button>C</button>';
    document.body.append(container);
    const buttons = Array.from(container.querySelectorAll('button'));
    const cleanup = arrowKeyRovingTabindex(container, {
      selector: 'button',
      orientation: 'horizontal',
    });
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, -1, -1]);
    buttons[0]!.focus();
    press(container, 'ArrowRight');
    expect(document.activeElement).toBe(buttons[1]!);
    press(container, 'End');
    expect(document.activeElement).toBe(buttons[2]!);
    press(container, 'Home');
    expect(document.activeElement).toBe(buttons[0]!);
    cleanup();
    press(container, 'ArrowRight');
    expect(document.activeElement).toBe(buttons[0]!);
  });

  it('supports vertical roving and ignores irrelevant arrows', () => {
    const container = document.createElement('div');
    container.innerHTML = '<button>A</button><button disabled>B</button><button>C</button>';
    document.body.append(container);
    const buttons = Array.from(container.querySelectorAll('button'));
    const cleanup = arrowKeyRovingTabindex(container, {
      selector: 'button',
      orientation: 'vertical',
    });
    buttons[0]!.focus();
    press(container, 'ArrowRight');
    expect(document.activeElement).toBe(buttons[0]!);
    press(container, 'ArrowDown');
    expect(document.activeElement).toBe(buttons[2]!);
    press(container, 'ArrowUp');
    expect(document.activeElement).toBe(buttons[0]!);
    cleanup();
  });
});

describe('FocusTrap', () => {
  it('focuses first focusable on activation and cycles Tab at boundaries', () => {
    const prior = document.createElement('button');
    prior.textContent = 'prior';
    const host = document.createElement('div');
    host.innerHTML = '<button>first</button><button disabled>skip</button><button>last</button>';
    document.body.append(prior, host);
    prior.focus();
    const [first, , last] = Array.from(host.querySelectorAll('button'));
    const trap = new FocusTrap(host);
    trap.activate();
    expect(document.activeElement).toBe(first);
    press(last!, 'Tab');
    expect(document.activeElement).toBe(first);
    press(first!, 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(last);
    trap.deactivate();
  });

  it('restores prior focus on deactivate', () => {
    const prior = document.createElement('button');
    const host = document.createElement('div');
    host.innerHTML = '<button>inside</button>';
    document.body.append(prior, host);
    prior.focus();
    const trap = new FocusTrap(host);
    trap.activate();
    trap.deactivate();
    expect(document.activeElement).toBe(prior);
  });

  it('ignores activation when no focusable elements exist', () => {
    const prior = document.createElement('button');
    const host = document.createElement('div');
    host.innerHTML = '<button disabled>disabled</button><button tabindex="-1">negative</button>';
    document.body.append(prior, host);
    prior.focus();
    const trap = new FocusTrap(host);
    trap.activate();
    expect(document.activeElement).toBe(prior);
    trap.deactivate();
  });
});
