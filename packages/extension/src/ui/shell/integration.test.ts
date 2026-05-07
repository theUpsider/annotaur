import { afterEach, describe, expect, it } from 'vitest';

import { AnnDialog } from './components/ann-dialog.js';
import { AnnList, type AnnListItem } from './components/ann-list.js';
import { mountShell } from './layout/shell.js';

const press = (target: EventTarget, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
  document.documentElement.removeAttribute('data-annotaur-theme');
});

describe('shell integration', () => {
  it('coordinates theme, toasts, dialog, list virtualization, and tabs', async () => {
    const handle = mountShell({ theme: 'light' });
    expect(document.querySelectorAll('#annotaur-tokens')).toHaveLength(1);
    handle.themeController.apply('dark');
    expect(document.documentElement.getAttribute('data-annotaur-theme')).toBe('dark');

    handle.toastHost.show({ message: 'One', autoDismissMs: 0 });
    handle.toastHost.show({ message: 'Two', autoDismissMs: 0 });
    handle.toastHost.show({ message: 'Three', autoDismissMs: 0 });
    expect(
      Array.from(handle.toastHost.shadowRoot!.querySelectorAll('ann-toast')).map(
        (toast) => toast.textContent,
      ),
    ).toEqual(['One', 'Two', 'Three']);

    const prior = document.createElement('button');
    prior.textContent = 'Prior';
    const dialog = new AnnDialog();
    dialog.innerHTML = '<button slot="body">Inside</button>';
    handle.root.append(prior, dialog);
    prior.focus();
    const promise = dialog.open();
    expect(dialog.hasAttribute('open')).toBe(true);
    dialog.close('close');
    await expect(promise).resolves.toEqual({ reason: 'close' });
    expect(document.activeElement).toBe(prior);

    const list = new AnnList();
    list.setAttribute('row-height', '32');
    handle.root.append(list);
    list.items = Array.from(
      { length: 200 },
      (_, index): AnnListItem => ({ id: String(index), label: `Row ${index}` }),
    );
    expect(list.shadowRoot!.querySelectorAll('.row').length).toBeLessThan(200);

    const tabs = document.createElement('ann-tabs');
    tabs.innerHTML = '<ann-tab label="A">A panel</ann-tab><ann-tab label="B">B panel</ann-tab>';
    handle.root.append(tabs);
    press(tabs.shadowRoot!.querySelector('[role="tablist"]')!, 'ArrowRight');
    expect(
      tabs.shadowRoot!.querySelectorAll('[role="tab"]')[1]!.getAttribute('aria-selected'),
    ).toBe('true');
    expect(tabs.shadowRoot!.querySelectorAll('[role="tabpanel"]')[0]!.hasAttribute('hidden')).toBe(
      true,
    );
    handle.dispose();
  });
});
