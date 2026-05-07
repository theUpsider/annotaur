import { afterEach, describe, expect, it, vi } from 'vitest';

import './ann-checkbox.js';
import './ann-color-chip.js';
import './ann-empty-state.js';
import './ann-radio.js';
import './ann-search-bar.js';
import './ann-select.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('ann-checkbox', () => {
  it('click toggles checked and aria-checked', () => {
    const el = document.createElement('ann-checkbox');
    document.body.append(el);
    el.shadowRoot!.querySelector('input')!.click();
    expect(el.hasAttribute('checked')).toBe(true);
    expect(el.getAttribute('aria-checked')).toBe('true');
  });
  it('disabled blocks toggle', () => {
    const el = document.createElement('ann-checkbox');
    el.setAttribute('disabled', '');
    document.body.append(el);
    el.shadowRoot!.querySelector('input')!.click();
    expect(el.hasAttribute('checked')).toBe(false);
  });
  it('Space activates native checkbox', () => {
    const el = document.createElement('ann-checkbox');
    document.body.append(el);
    const input = el.shadowRoot!.querySelector('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.getAttribute('aria-checked')).toBe('true');
  });
  it('emits composed change detail', () => {
    const el = document.createElement('ann-checkbox');
    const listener = vi.fn();
    el.setAttribute('value', 'v');
    el.addEventListener('annotaur:change', listener);
    document.body.append(el);
    el.shadowRoot!.querySelector('input')!.click();
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { checked: true, value: 'v' } }),
    );
  });
});

describe('ann-radio', () => {
  it('click checks radio and updates aria', () => {
    const el = document.createElement('ann-radio');
    document.body.append(el);
    el.shadowRoot!.querySelector('input')!.click();
    expect(el.hasAttribute('checked')).toBe(true);
    expect(el.getAttribute('aria-checked')).toBe('true');
  });
  it('radios in the same group are exclusive', () => {
    const wrap = document.createElement('div');
    wrap.innerHTML = '<ann-radio name="g"></ann-radio><ann-radio name="g"></ann-radio>';
    document.body.append(wrap);
    const [a, b] = Array.from(wrap.querySelectorAll('ann-radio'));
    a!.shadowRoot!.querySelector('input')!.click();
    b!.shadowRoot!.querySelector('input')!.click();
    expect(a!.hasAttribute('checked')).toBe(false);
    expect(b!.hasAttribute('checked')).toBe(true);
  });
  it('disabled blocks selection', () => {
    const el = document.createElement('ann-radio');
    el.setAttribute('disabled', '');
    document.body.append(el);
    el.shadowRoot!.querySelector('input')!.click();
    expect(el.hasAttribute('checked')).toBe(false);
  });
  it('keyboard Space activation flows through native change', () => {
    const el = document.createElement('ann-radio');
    document.body.append(el);
    const input = el.shadowRoot!.querySelector('input')!;
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.hasAttribute('checked')).toBe(true);
  });
});

describe('ann-select', () => {
  it('mirrors light DOM options into native select', async () => {
    const el = document.createElement('ann-select');
    el.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    document.body.append(el);
    await Promise.resolve();
    expect(el.shadowRoot!.querySelectorAll('option')).toHaveLength(2);
  });
  it('setting value selects matching option', () => {
    const el = document.createElement('ann-select');
    el.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    el.setAttribute('value', 'b');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('select')!.value).toBe('b');
  });
  it('change event bubbles with value detail', () => {
    const el = document.createElement('ann-select');
    const listener = vi.fn();
    el.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    el.addEventListener('annotaur:change', listener);
    document.body.append(el);
    const select = el.shadowRoot!.querySelector('select')!;
    select.value = 'b';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { value: 'b', name: null } }),
    );
  });
  it('forwards disabled and name attributes', () => {
    const el = document.createElement('ann-select');
    el.setAttribute('disabled', '');
    el.setAttribute('name', 'kind');
    document.body.append(el);
    const select = el.shadowRoot!.querySelector('select')!;
    expect(select.disabled).toBe(true);
    expect(select.name).toBe('kind');
  });
  it('value property writes through to the internal select', () => {
    const el = document.createElement('ann-select') as HTMLElement & { value: string };
    el.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    document.body.append(el);
    el.value = 'b';
    expect(el.shadowRoot!.querySelector('select')!.value).toBe('b');
  });
  it('keeps attribute value when disconnected and tolerates early reactions', () => {
    const el = document.createElement('ann-select') as HTMLElement & { value: string };
    el.value = 'early';
    el.setAttribute('disabled', '');
    expect(el.value).toBe('early');
  });
});

describe('ann-color-chip', () => {
  it('maps each annotation color to CSS variables', () => {
    const el = document.createElement('ann-color-chip');
    document.body.append(el);
    for (const color of ['yellow', 'red', 'green', 'blue', 'orange', 'purple']) {
      el.setAttribute('color', color);
      expect(el.style.getPropertyValue('--ann-chip-bg')).toBe(`var(--ann-accent-${color}-bg)`);
    }
  });
  it('propagates aria-label to visual chip', () => {
    const el = document.createElement('ann-color-chip');
    el.setAttribute('aria-label', 'Blue annotation');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('.chip')!.getAttribute('aria-label')).toBe(
      'Blue annotation',
    );
  });
  it('defaults invalid colors to yellow', () => {
    const el = document.createElement('ann-color-chip');
    el.setAttribute('color', 'teal');
    document.body.append(el);
    expect(el.style.getPropertyValue('--ann-chip-bg')).toBe('var(--ann-accent-yellow-bg)');
  });
  it('updates reactively when color changes', () => {
    const el = document.createElement('ann-color-chip');
    document.body.append(el);
    el.setAttribute('color', 'purple');
    expect(el.style.getPropertyValue('--ann-chip-border')).toBe('var(--ann-accent-purple-border)');
  });
});

describe('ann-search-bar', () => {
  it('typing within debounce emits one search event', () => {
    vi.useFakeTimers();
    const el = document.createElement('ann-search-bar');
    const listener = vi.fn();
    el.addEventListener('annotaur:search', listener);
    document.body.append(el);
    const input = el.shadowRoot!.querySelector('ann-input') as HTMLElement & { value: string };
    input.value = 'a';
    input.dispatchEvent(new CustomEvent('annotaur:input', { bubbles: true, composed: true }));
    input.value = 'ab';
    input.dispatchEvent(new CustomEvent('annotaur:input', { bubbles: true, composed: true }));
    vi.advanceTimersByTime(200);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ detail: { query: 'ab' } }));
  });
  it('clear button emits empty query', () => {
    const el = document.createElement('ann-search-bar');
    const listener = vi.fn();
    el.setAttribute('value', 'abc');
    el.addEventListener('annotaur:search', listener);
    document.body.append(el);
    el.shadowRoot!.querySelector<HTMLButtonElement>('.clear')!.click();
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ detail: { query: '' } }));
  });
  it('clear button appears only when value is non-empty', () => {
    const el = document.createElement('ann-search-bar');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('.clear')!.hidden).toBe(true);
    el.setAttribute('value', 'x');
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('.clear')!.hidden).toBe(false);
  });
  it('placeholder forwards to inner input', () => {
    const el = document.createElement('ann-search-bar');
    el.setAttribute('placeholder', 'Find');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('ann-input')!.getAttribute('placeholder')).toBe('Find');
  });
});

describe('ann-empty-state', () => {
  it('projects named slots', () => {
    const el = document.createElement('ann-empty-state');
    el.innerHTML =
      '<span slot="title">Empty</span><span slot="message">No notes</span><button slot="cta">Create</button>';
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('slot[name="title"]')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('slot[name="message"]')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('slot[name="cta"]')).not.toBeNull();
  });
  it('CTA slot click bubbles from light DOM', () => {
    const el = document.createElement('ann-empty-state');
    const button = document.createElement('button');
    const listener = vi.fn();
    button.slot = 'cta';
    button.textContent = 'Create';
    el.append(button);
    el.addEventListener('click', listener);
    document.body.append(el);
    button.click();
    expect(listener).toHaveBeenCalledTimes(1);
  });
  it('renders centered empty section', () => {
    const el = document.createElement('ann-empty-state');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('section.empty')).not.toBeNull();
  });
  it('accepts icon slot', () => {
    const el = document.createElement('ann-empty-state');
    el.innerHTML = '<ann-icon slot="icon" name="info"></ann-icon>';
    document.body.append(el);
    expect(el.querySelector('[slot="icon"]')).not.toBeNull();
  });
});
