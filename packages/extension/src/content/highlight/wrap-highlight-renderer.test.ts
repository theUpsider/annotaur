import { afterEach, describe, expect, it } from 'vitest';

import { createWrapHighlightRenderer } from './wrap-highlight-renderer.js';
import {
  annotationId,
  rangeAcross,
  rangeInText,
  textNode,
  textNodeContaining,
} from './test-helpers.test.js';

describe('WrapHighlightRenderer', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('wraps a single text node range into one mark', () => {
    document.body.innerHTML = '<p>Hello world</p>';
    const renderer = createWrapHighlightRenderer(document);
    renderer.render({
      id: annotationId('a1'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });

    expect(document.body.innerHTML).toContain(
      '<mark class="annotaur-highlight annotaur-color-yellow"',
    );
    expect(document.querySelectorAll('mark[data-annotation-id="a1"]')).toHaveLength(1);
    expect(renderer.list()).toEqual(['a1']);
    renderer.dispose();
  });

  it('wraps multi-text-node and element-boundary ranges fragment by fragment', () => {
    document.body.innerHTML = '<p>One <em>two</em> three</p>';
    const renderer = createWrapHighlightRenderer(document);
    const start = textNode('p');
    const end = textNode('p em');
    renderer.render({
      id: annotationId('a2'),
      range: rangeAcross(start, 1, end, 2),
      color: 'green',
    });

    const marks = [...document.querySelectorAll('mark[data-annotation-id="a2"]')];
    expect(marks).toHaveLength(2);
    expect(marks.map((mark) => mark.textContent)).toEqual(['ne ', 'tw']);
    renderer.clear();
  });

  it('wraps a range crossing from nested element back to text sibling', () => {
    document.body.innerHTML = '<p><strong>Alpha</strong> beta</p>';
    const renderer = createWrapHighlightRenderer(document);
    renderer.render({
      id: annotationId('a3'),
      range: rangeAcross(textNode('strong'), 2, textNodeContaining(' beta'), 3),
      color: 'blue',
    });

    expect([...document.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
      'pha',
      ' be',
    ]);
    renderer.dispose();
  });

  it('is idempotent when rendering the same id twice', () => {
    document.body.innerHTML = '<p>Hello world</p>';
    const renderer = createWrapHighlightRenderer(document);
    renderer.render({
      id: annotationId('same'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });
    renderer.render({
      id: annotationId('same'),
      range: rangeInText(textNodeContaining(' world'), 1, 6),
      color: 'red',
    });

    const marks = [...document.querySelectorAll('mark[data-annotation-id="same"]')];
    expect(marks).toHaveLength(1);
    expect(marks[0]?.textContent).toBe('world');
    expect(marks[0]?.className).toContain('annotaur-color-red');
    renderer.dispose();
  });

  it('removes marks and restores/normalizes original DOM', () => {
    document.body.innerHTML = '<p>Hello world</p>';
    const original = document.body.innerHTML;
    const renderer = createWrapHighlightRenderer(document);
    renderer.render({
      id: annotationId('a4'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'purple',
    });

    renderer.remove(annotationId('a4'));

    expect(document.body.innerHTML).toBe(original);
    expect(renderer.list()).toEqual([]);
    renderer.dispose();
  });

  it('reconciles stale, visible, and orphan entries', () => {
    document.body.innerHTML = '<p>Alpha beta gamma</p>';
    const renderer = createWrapHighlightRenderer(document);
    renderer.render({
      id: annotationId('old'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });

    renderer.reconcile([
      {
        id: annotationId('new'),
        range: rangeInText(textNodeContaining(' beta gamma'), 1, 5),
        color: 'orange',
      },
      { id: annotationId('orphan'), range: null, color: 'red', orphan: true },
    ]);

    expect(document.querySelector('[data-annotation-id="old"]')).toBeNull();
    expect(document.querySelector('[data-annotation-id="new"]')?.textContent).toBe('beta');
    expect(document.querySelector('[data-annotation-id="orphan"]')).toBeNull();
    expect(renderer.list()).toEqual(['new', 'orphan']);
    renderer.dispose();
  });

  it('clear leaves DOM equal to the pre-render snapshot and orphan range is tracked only', () => {
    document.body.innerHTML = '<p>Alpha beta</p>';
    const original = document.body.innerHTML;
    const renderer = createWrapHighlightRenderer(document);
    renderer.render({
      id: annotationId('visible'),
      range: rangeInText(textNode('p'), 0, 5),
      color: 'yellow',
    });
    renderer.render({
      id: annotationId('orphan-range'),
      range: rangeInText(textNodeContaining(' beta'), 1, 5),
      color: 'red',
      orphan: true,
    });
    expect(document.querySelector('[data-annotation-id="orphan-range"]')).toBeNull();

    renderer.clear();

    expect(document.body.innerHTML).toBe(original);
    expect(renderer.list()).toEqual([]);
    renderer.dispose();
  });

  it('remove is a no-op for unknown annotation ids', () => {
    document.body.innerHTML = '<p>Alpha beta</p>';
    const original = document.body.innerHTML;
    const renderer = createWrapHighlightRenderer(document);

    renderer.remove(annotationId('missing'));

    expect(document.body.innerHTML).toBe(original);
    renderer.dispose();
  });
});
