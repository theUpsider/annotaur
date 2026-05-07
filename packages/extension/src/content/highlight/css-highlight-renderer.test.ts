import { afterEach, describe, expect, it } from 'vitest';

import { createCssHighlightRenderer, supportsCssHighlights } from './css-highlight-renderer.js';
import { annotationId, rangeInText, textNode } from './test-helpers.test.js';

class MockHighlight extends Set<Range> {}

const installCssHighlightMock = (): Map<string, MockHighlight> => {
  const registry = new Map<string, MockHighlight>();
  Object.defineProperty(window, 'CSS', { configurable: true, value: { highlights: registry } });
  Object.defineProperty(window, 'Highlight', { configurable: true, value: MockHighlight });
  return registry;
};

describe('CssHighlightRenderer', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    Reflect.deleteProperty(window, 'CSS');
    Reflect.deleteProperty(window, 'Highlight');
  });

  it('reports unavailable when the API is absent', () => {
    expect(supportsCssHighlights(document)).toBe(false);
    expect(() => createCssHighlightRenderer(document)).toThrow(
      'CSS Custom Highlight API is not available',
    );
  });

  it('registers a range under the per-color Highlight instance', () => {
    const registry = installCssHighlightMock();
    document.body.innerHTML = '<p>Hello world</p>';
    const renderer = createCssHighlightRenderer(document);
    renderer.render({
      id: annotationId('a1'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });

    expect(supportsCssHighlights(document)).toBe(true);
    expect(registry.get('annotaur-yellow')?.size).toBe(1);
    expect(renderer.list()).toEqual(['a1']);
    renderer.dispose();
  });

  it('removes a registered range and tracks range-present orphans without rendering', () => {
    const registry = installCssHighlightMock();
    document.body.innerHTML = '<p>Hello world</p>';
    const renderer = createCssHighlightRenderer(document);
    renderer.render({
      id: annotationId('a1'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'red',
    });
    renderer.render({
      id: annotationId('orphan'),
      range: rangeInText(textNode('p'), 6, 11),
      color: 'blue',
      orphan: true,
    });

    renderer.remove(annotationId('a1'));

    expect(registry.get('annotaur-red')?.size).toBe(0);
    expect(registry.get('annotaur-blue')?.size).toBe(0);
    expect(renderer.list()).toEqual(['orphan']);
    renderer.dispose();
  });

  it('clears all per-color Highlight instances and reconciles entries', () => {
    const registry = installCssHighlightMock();
    document.body.innerHTML = '<p>Alpha beta gamma</p>';
    const renderer = createCssHighlightRenderer(document);
    renderer.render({
      id: annotationId('old'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });

    renderer.reconcile([
      { id: annotationId('new'), range: rangeInText(textNode('p'), 6, 10), color: 'green' },
      { id: annotationId('orphan'), range: null, color: 'purple' },
    ]);

    expect(registry.get('annotaur-yellow')?.size).toBe(0);
    expect(registry.get('annotaur-green')?.size).toBe(1);
    expect(renderer.list()).toEqual(['new', 'orphan']);

    renderer.clear();

    expect([...registry.values()].every((highlight) => highlight.size === 0)).toBe(true);
    expect(renderer.list()).toEqual([]);
    renderer.dispose();
  });

  it('dispose unregisters per-color Highlight instances', () => {
    const registry = installCssHighlightMock();
    document.body.innerHTML = '<p>Hello world</p>';
    const renderer = createCssHighlightRenderer(document);
    renderer.render({
      id: annotationId('a1'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });

    renderer.dispose();

    expect(registry.size).toBe(0);
  });
});
