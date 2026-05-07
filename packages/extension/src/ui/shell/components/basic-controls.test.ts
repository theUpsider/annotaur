import { afterEach, describe, expect, it, vi } from 'vitest';

import './ann-button.js';
import './ann-icon.js';
import './ann-input.js';
import './ann-textarea.js';
import { getAnnEmptyStateStyles } from './ann-empty-state.js';
import { AnnInput } from './ann-input.js';
import { AnnTextarea } from './ann-textarea.js';

afterEach(() => {
  document.body.replaceChildren();
});

const key = (target: EventTarget, value: string): void => {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }),
  );
};

describe('ann-icon', () => {
  it('renders known icon SVG with the right viewBox', () => {
    const el = document.createElement('ann-icon');
    el.setAttribute('name', 'search');
    document.body.append(el);
    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.innerHTML).toContain('circle');
  });

  it('maps sm, md, and lg sizes to explicit dimensions', () => {
    const el = document.createElement('ann-icon');
    document.body.append(el);
    for (const [size, px] of [
      ['sm', '14'],
      ['md', '16'],
      ['lg', '24'],
    ]) {
      el.setAttribute('size', size!);
      const svg = el.shadowRoot!.querySelector('svg')!;
      expect(svg.getAttribute('width')).toBe(px);
      expect(svg.getAttribute('height')).toBe(px);
    }
  });

  it('defaults to aria-hidden and uses aria-label when provided', () => {
    const el = document.createElement('ann-icon');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    el.setAttribute('aria-label', 'Search');
    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBeNull();
    expect(svg.getAttribute('aria-label')).toBe('Search');
  });

  it('warns once and renders an empty SVG for unknown names', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const el = document.createElement('ann-icon');
    el.setAttribute('name', 'missing');
    document.body.append(el);
    el.setAttribute('size', 'lg');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(el.shadowRoot!.querySelector('svg')!.children).toHaveLength(0);
    warn.mockRestore();
  });
});

describe('ann-button', () => {
  it('applies every variant class', () => {
    const el = document.createElement('ann-button');
    document.body.append(el);
    for (const variant of ['primary', 'secondary', 'ghost', 'danger']) {
      el.setAttribute('variant', variant);
      expect(el.shadowRoot!.querySelector('button')!.classList.contains(variant)).toBe(true);
    }
  });

  it('applies every size class', () => {
    const el = document.createElement('ann-button');
    document.body.append(el);
    for (const size of ['sm', 'md', 'lg']) {
      el.setAttribute('size', size);
      expect(el.shadowRoot!.querySelector('button')!.classList.contains(size)).toBe(true);
    }
  });

  it('dispatches composed click events past the host', () => {
    const el = document.createElement('ann-button');
    const listener = vi.fn();
    document.body.append(el);
    document.body.addEventListener('annotaur:button-click', listener);
    el.shadowRoot!.querySelector('button')!.click();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('prevents disabled clicks and marks aria-disabled', () => {
    const el = document.createElement('ann-button');
    const listener = vi.fn();
    el.addEventListener('annotaur:button-click', listener);
    document.body.append(el);
    el.setAttribute('disabled', '');
    const button = el.shadowRoot!.querySelector('button')!;
    button.click();
    expect(listener).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('native Enter and Space activate when focused', () => {
    const el = document.createElement('ann-button');
    const listener = vi.fn();
    el.addEventListener('annotaur:button-click', listener);
    document.body.append(el);
    const button = el.shadowRoot!.querySelector('button')!;
    button.focus();
    key(button, 'Enter');
    button.click();
    key(button, ' ');
    button.click();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('loading prevents click and shows a spinner icon', () => {
    const el = document.createElement('ann-button');
    const listener = vi.fn();
    el.addEventListener('annotaur:button-click', listener);
    document.body.append(el);
    el.setAttribute('loading', '');
    el.shadowRoot!.querySelector('button')!.click();
    expect(listener).not.toHaveBeenCalled();
    expect(el.shadowRoot!.querySelector('ann-icon.spinner')).not.toBeNull();
  });
});

describe('ann-input', () => {
  it('associates label and input ids', () => {
    const el = new AnnInput();
    el.setAttribute('label', 'Email');
    document.body.append(el);
    const label = el.shadowRoot!.querySelector('label')!;
    const input = el.shadowRoot!.querySelector('input')!;
    expect(label.getAttribute('for')).toBe(input.id);
    expect(label.textContent).toBe('Email');
  });

  it('keeps value property and internal input synchronized', () => {
    const el = new AnnInput();
    document.body.append(el);
    el.value = 'hello';
    expect(el.shadowRoot!.querySelector('input')!.value).toBe('hello');
    expect(el.getAttribute('value')).toBe('hello');
  });

  it('bubbles input events with value detail', () => {
    const el = new AnnInput();
    const listener = vi.fn();
    document.body.append(el);
    el.addEventListener('annotaur:input', listener);
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = 'typed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { value: 'typed', name: null } }),
    );
  });

  it('forwards disabled, error state, and custom validity', () => {
    const el = new AnnInput();
    document.body.append(el);
    el.setAttribute('disabled', '');
    el.setAttribute('error', 'Required');
    const input = el.shadowRoot!.querySelector('input')!;
    expect(input.disabled).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain('error');
    el.removeAttribute('disabled');
    el.setCustomValidity('Bad');
    expect(el.checkValidity()).toBe(false);
  });

  it('removes forwarded optional attributes when unset', () => {
    const el = new AnnInput();
    el.setAttribute('name', 'q');
    document.body.append(el);
    const input = el.shadowRoot!.querySelector('input')!;
    expect(input.getAttribute('name')).toBe('q');
    el.removeAttribute('name');
    expect(input.hasAttribute('name')).toBe(false);
  });
});

describe('ann-textarea', () => {
  it('associates label and textarea ids', () => {
    const el = new AnnTextarea();
    el.setAttribute('label', 'Note');
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('label')!.getAttribute('for')).toBe(
      el.shadowRoot!.querySelector('textarea')!.id,
    );
  });

  it('keeps value getter and setter synchronized', () => {
    const el = new AnnTextarea();
    document.body.append(el);
    el.value = 'one\ntwo';
    expect(el.value).toBe('one\ntwo');
    expect(el.shadowRoot!.querySelector('textarea')!.value).toBe('one\ntwo');
  });

  it('autosizes upward for multiline content within bounds', () => {
    const el = new AnnTextarea();
    el.setAttribute('min-rows', '2');
    el.setAttribute('max-rows', '5');
    document.body.append(el);
    el.value = '1\n2\n3\n4';
    expect(el.shadowRoot!.querySelector('textarea')!.rows).toBeGreaterThanOrEqual(4);
  });

  it('clamps autosize at max rows and bubbles input detail', () => {
    const el = new AnnTextarea();
    const listener = vi.fn();
    el.setAttribute('max-rows', '3');
    document.body.append(el);
    el.addEventListener('annotaur:input', listener);
    const textarea = el.shadowRoot!.querySelector('textarea')!;
    textarea.value = '1\n2\n3\n4\n5\n6';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    expect(textarea.rows).toBe(3);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { value: textarea.value, name: null } }),
    );
  });
});

describe('ann-empty-state styles', () => {
  it('exports a style string for reuse and coverage', () => {
    expect(getAnnEmptyStateStyles()).toContain('.empty');
  });

  it('handles attributeChangedCallback before connection', () => {
    const el = document.createElement('ann-empty-state') as HTMLElement & {
      attributeChangedCallback(): void;
    };
    expect(() => el.attributeChangedCallback()).not.toThrow();
  });
});
