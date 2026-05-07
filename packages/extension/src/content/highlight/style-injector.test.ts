import { afterEach, describe, expect, it } from 'vitest';

import {
  COLOR_VALUES,
  HIGHLIGHT_STYLE_ID,
  buildHighlightStyles,
  injectHighlightStyles,
  removeHighlightStyles,
} from './style-injector.js';

describe('highlight style injector', () => {
  afterEach(() => {
    removeHighlightStyles(document);
  });

  it('injects palette variables and per-color rules', () => {
    const style = injectHighlightStyles(document);

    expect(style.id).toBe(HIGHLIGHT_STYLE_ID);
    expect(style.textContent).toContain('--annotaur-color-yellow');
    expect(style.textContent).toContain(COLOR_VALUES.yellow);
    expect(style.textContent).toContain('::highlight(annotaur-purple)');
    expect(style.textContent).toContain('.annotaur-highlight.annotaur-color-blue');
    expect(buildHighlightStyles()).toContain('--annotaur-orphan-pattern');
  });

  it('is idempotent by replacing an existing style element', () => {
    const first = injectHighlightStyles(document);
    first.textContent = 'old';
    const second = injectHighlightStyles(document);

    expect(second).not.toBe(first);
    expect(document.querySelectorAll(`#${HIGHLIGHT_STYLE_ID}`)).toHaveLength(1);
    expect(second.textContent).not.toBe('old');
  });

  it('removes injected styles', () => {
    injectHighlightStyles(document);
    removeHighlightStyles(document);

    expect(document.getElementById(HIGHLIGHT_STYLE_ID)).toBeNull();
  });

  it('is safe to remove when styles were never injected', () => {
    removeHighlightStyles(document);

    expect(document.getElementById(HIGHLIGHT_STYLE_ID)).toBeNull();
  });
});
