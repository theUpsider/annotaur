import { afterEach, describe, expect, it, vi } from 'vitest';

import { AnnotaurToolbar, registerAnnotaurToolbar } from './annotaur-toolbar.js';

const shadow = (toolbar: AnnotaurToolbar): ShadowRoot => {
  expect(toolbar.shadowRoot).toBeInstanceOf(ShadowRoot);
  return toolbar.shadowRoot!;
};

describe('AnnotaurToolbar', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('registers the custom element idempotently', () => {
    const first = registerAnnotaurToolbar();
    const second = registerAnnotaurToolbar();

    expect(first).toBe(AnnotaurToolbar);
    expect(second).toBe(AnnotaurToolbar);
    expect(customElements.get('annotaur-toolbar')).toBe(AnnotaurToolbar);
  });

  it('shows at a computed position and keeps styles isolated in shadow DOM', () => {
    const toolbar = new AnnotaurToolbar();
    document.body.append(toolbar);

    toolbar.showAt(new DOMRect(100, 100, 80, 20), { defaultColor: 'purple' });

    expect(toolbar.dataset.visible).toBe('true');
    expect(toolbar.style.top).toBe('44px');
    expect(toolbar.style.left).toBe('8px');
    expect(shadow(toolbar).querySelector('style')?.textContent).toContain('2147483646');
    expect(
      shadow(toolbar).querySelector<HTMLButtonElement>('[data-action="note"]')?.ariaLabel,
    ).toBe('Add note with purple highlight');
  });

  it('emits color events from color buttons', () => {
    const toolbar = new AnnotaurToolbar();
    document.body.append(toolbar);
    const publicHandler = vi.fn();
    const domHandler = vi.fn();
    toolbar.on('color', publicHandler);
    toolbar.addEventListener('annotaur:color', domHandler);

    shadow(toolbar).querySelector<HTMLButtonElement>('[data-color="green"]')?.click();

    expect(publicHandler).toHaveBeenCalledWith('green');
    expect(domHandler).toHaveBeenCalledWith(expect.objectContaining({ detail: 'green' }));
  });

  it('ignores clicks that are not toolbar buttons', () => {
    const toolbar = new AnnotaurToolbar();
    document.body.append(toolbar);
    const handler = vi.fn();
    toolbar.on('color', handler);

    shadow(toolbar)
      .querySelector('.shell')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(handler).not.toHaveBeenCalled();
  });

  it('opens note editor, emits save text, and closes the editor', () => {
    const toolbar = new AnnotaurToolbar();
    document.body.append(toolbar);
    const noteHandler = vi.fn();
    const saveHandler = vi.fn();
    toolbar.on('note', noteHandler);
    toolbar.on('save-note', saveHandler);
    const root = shadow(toolbar);

    root.querySelector<HTMLButtonElement>('[data-action="note"]')?.click();
    const editor = root.querySelector<HTMLElement>('.note-editor');
    const textarea = root.querySelector<HTMLTextAreaElement>('textarea');
    expect(editor?.dataset.open).toBe('true');
    expect(noteHandler).toHaveBeenCalledWith('');

    if (textarea) {
      textarea.value = 'Saved note';
    }
    root.querySelector<HTMLButtonElement>('[data-action="save-note"]')?.click();

    expect(saveHandler).toHaveBeenCalledWith('Saved note');
    expect(editor?.dataset.open).toBe('false');
  });

  it('cycles buttons with Tab, activates with Enter, and hides with Escape', () => {
    const toolbar = new AnnotaurToolbar();
    document.body.append(toolbar);
    toolbar.showAt(new DOMRect(100, 100, 80, 20));
    const closeHandler = vi.fn();
    const colorHandler = vi.fn();
    toolbar.on('close', closeHandler);
    toolbar.on('color', colorHandler);
    const buttons = [...shadow(toolbar).querySelectorAll<HTMLButtonElement>('button')];
    buttons[0]?.focus();

    buttons[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(shadow(toolbar).activeElement).toBe(buttons[1]);

    buttons[1]?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
    );
    expect(shadow(toolbar).activeElement).toBe(buttons[0]);

    buttons[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(colorHandler).toHaveBeenCalledWith('yellow');

    buttons[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(toolbar.dataset.visible).toBe('false');
    expect(closeHandler).toHaveBeenCalledWith(undefined);
  });

  it('unsubscribes public handlers and clears them when disconnected', () => {
    const toolbar = new AnnotaurToolbar();
    document.body.append(toolbar);
    const handler = vi.fn();
    const unsubscribe = toolbar.on('color', handler);
    unsubscribe();

    shadow(toolbar).querySelector<HTMLButtonElement>('[data-color="blue"]')?.click();
    toolbar.remove();

    expect(handler).not.toHaveBeenCalled();
  });

  it('handles missing custom element definitions without redefining existing constructors', () => {
    expect(registerAnnotaurToolbar()).toBe(AnnotaurToolbar);
  });
});
