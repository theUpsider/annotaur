import { describe, expect, it } from 'vitest';

import { registerAllComponents } from './index.js';

describe('component registry', () => {
  it('registers all expected shell component tag names', () => {
    registerAllComponents();
    for (const tag of [
      'ann-icon',
      'ann-button',
      'ann-input',
      'ann-textarea',
      'ann-checkbox',
      'ann-radio',
      'ann-select',
      'ann-color-chip',
      'ann-search-bar',
      'ann-empty-state',
      'ann-toast',
      'ann-toast-host',
      'ann-dialog',
      'ann-tab',
      'ann-tabs',
      'ann-list',
    ]) {
      expect(customElements.get(tag)).toBeDefined();
    }
  });

  it('is idempotent when called twice', () => {
    expect(() => {
      registerAllComponents();
      registerAllComponents();
    }).not.toThrow();
  });
});
