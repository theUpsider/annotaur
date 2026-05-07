import { afterEach, describe, expect, it } from 'vitest';

import { mountShell } from './shell.js';

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
  document.documentElement.removeAttribute('data-annotaur-theme');
});

describe('mountShell', () => {
  it('injects one tokens style across multiple mounts', () => {
    const first = mountShell();
    const second = mountShell({ rootId: 'other-root' });
    expect(document.querySelectorAll('#annotaur-tokens')).toHaveLength(1);
    first.dispose();
    second.dispose();
  });

  it('applies theme through the returned controller', () => {
    const handle = mountShell({ theme: 'light' });
    expect(document.documentElement.getAttribute('data-annotaur-theme')).toBe('light');
    handle.themeController.apply('dark');
    expect(document.documentElement.getAttribute('data-annotaur-theme')).toBe('dark');
    handle.dispose();
  });

  it('shows toasts through the handle host', () => {
    const handle = mountShell();
    handle.toastHost.show({ message: 'Hello', autoDismissMs: 0 });
    expect(handle.toastHost.shadowRoot!.querySelector('ann-toast')!.textContent).toBe('Hello');
    handle.dispose();
  });

  it('dispose removes injected shell-owned elements', () => {
    const handle = mountShell();
    handle.dispose();
    expect(document.getElementById('annotaur-tokens')).toBeNull();
    expect(document.getElementById('annotaur-visually-hidden')).toBeNull();
    expect(handle.root.isConnected).toBe(false);
    expect(handle.liveRegion.element.isConnected).toBe(false);
  });
});
