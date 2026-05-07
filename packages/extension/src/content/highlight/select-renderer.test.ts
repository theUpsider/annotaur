import { afterEach, describe, expect, it } from 'vitest';

import { createHighlightRenderer } from './select-renderer.js';

class MockHighlight extends Set<Range> {}

describe('createHighlightRenderer', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    Reflect.deleteProperty(window, 'CSS');
    Reflect.deleteProperty(window, 'Highlight');
  });

  it('selects CSS Custom Highlight renderer when available', () => {
    Object.defineProperty(window, 'CSS', { configurable: true, value: { highlights: new Map() } });
    Object.defineProperty(window, 'Highlight', { configurable: true, value: MockHighlight });

    const renderer = createHighlightRenderer(document);

    expect(renderer.kind).toBe('css');
    renderer.dispose();
  });

  it('falls back to wrapper renderer when CSS.highlights is absent', () => {
    const renderer = createHighlightRenderer(document);

    expect(renderer.kind).toBe('wrap');
    renderer.dispose();
  });
});
