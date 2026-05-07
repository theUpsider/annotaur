import { describe, expect, it, vi } from 'vitest';

import { ThemeController } from './theme-controller.js';
import { annotationColorTokens, colorTokens, motionTokens, spacingTokens } from './tokens.js';
import { tokensToCss } from './tokens.css.js';

describe('theme tokens', () => {
  it('exposes exhaustive light and dark color keys', () => {
    expect(Object.keys(colorTokens.dark)).toEqual(Object.keys(colorTokens.light));
    expect(colorTokens.light.bg).toBe('#fbfaf7');
    expect(colorTokens.dark.text).toBe('#f2eee7');
  });

  it('exposes spacing, motion easing, and annotation colors', () => {
    expect(Object.keys(spacingTokens)).toEqual(['xs', 'sm', 'md', 'lg', 'xl']);
    expect(motionTokens.easing.standard).toContain('cubic-bezier');
    expect(Object.keys(annotationColorTokens.light)).toEqual([
      'yellow',
      'red',
      'green',
      'blue',
      'orange',
      'purple',
    ]);
  });

  it('serializes root, dark overrides, and all annotation accent variables', () => {
    const css = tokensToCss();
    expect(css).toContain(':root {');
    expect(css).toContain('--ann-color-bg: #fbfaf7');
    expect(css).toContain('[data-annotaur-theme="dark"]:root');
    for (const color of ['yellow', 'red', 'green', 'blue', 'orange', 'purple']) {
      expect(css).toContain(`--ann-accent-${color}-bg`);
      expect(css).toContain(`--ann-accent-${color}-text`);
      expect(css).toContain(`--ann-accent-${color}-border`);
    }
  });
});

describe('ThemeController', () => {
  it('applies light, dark, and system modes to the supplied root', () => {
    const root = document.createElement('html');
    const controller = new ThemeController();
    controller.apply('light', root);
    expect(root.getAttribute('data-annotaur-theme')).toBe('light');
    controller.apply('dark', root);
    expect(root.getAttribute('data-annotaur-theme')).toBe('dark');
    controller.apply('system', root);
    expect(root.hasAttribute('data-annotaur-theme')).toBe(false);
  });

  it('notifies listeners only when mode changes and supports unsubscribe', () => {
    const root = document.createElement('html');
    const controller = new ThemeController();
    const listener = vi.fn();
    const unsubscribe = controller.onChange(listener);
    controller.apply('dark', root);
    controller.apply('dark', root);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('dark', root);
    unsubscribe();
    controller.apply('light', root);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('exposes the last applied mode', () => {
    const controller = new ThemeController();
    expect(controller.mode).toBe('system');
    controller.apply('light', document.documentElement);
    expect(controller.mode).toBe('light');
    controller.reset(document.documentElement);
    expect(controller.mode).toBe('system');
  });
});
