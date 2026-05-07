import { afterEach, describe, expect, it, vi } from 'vitest';

import { createHighlightRenderer } from './select-renderer.js';
import { annotationId, rangeInText, textNode, textNodeContaining } from './test-helpers.test.js';

describe('highlight renderer integration', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    Reflect.deleteProperty(window, 'CSS');
    Reflect.deleteProperty(window, 'Highlight');
  });

  it('renders, interacts, observes mutations, reconciles, and disposes via selected renderer', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><p>Alpha beta gamma delta</p></main>';
    const renderer = createHighlightRenderer(document);
    expect(renderer.kind).toBe('wrap');

    const initialFirst = rangeInText(textNode('p'), 0, 10);
    const initialSecond = rangeInText(textNodeContaining(' beta'), 1, 5);
    const initialThird = rangeInText(textNodeContaining(' gamma delta'), 7, 12);
    const firstRange = initialFirst.cloneRange();
    const addedRange = initialSecond.cloneRange();
    renderer.render({ id: annotationId('first'), range: initialFirst, color: 'yellow' });
    renderer.render({ id: annotationId('second'), range: initialSecond, color: 'blue' });
    renderer.render({ id: annotationId('third'), range: initialThird, color: 'purple' });

    expect(renderer.list()).toEqual(['first', 'second', 'third']);
    expect(document.querySelectorAll('mark[data-annotation-id]')).toHaveLength(3);

    const hover = vi.fn();
    const click = vi.fn();
    const mutation = vi.fn();
    renderer.on('hover', hover);
    renderer.on('click', click);
    renderer.on('mutation', mutation);
    const secondMark = document.querySelector<HTMLElement>('[data-annotation-id="first"]');
    expect(secondMark).toBeInstanceOf(HTMLElement);
    const rect = new DOMRect(2, 3, 4, 5);
    vi.spyOn(secondMark as HTMLElement, 'getBoundingClientRect').mockReturnValue(rect);

    secondMark?.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, clientX: 11, clientY: 12 }),
    );
    secondMark?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 13, clientY: 14 }));

    expect(hover).toHaveBeenCalledWith({
      id: 'first',
      type: 'hover',
      clientX: 11,
      clientY: 12,
      targetRect: rect,
    });
    expect(click).toHaveBeenCalledWith(expect.objectContaining({ id: 'first', type: 'click' }));

    document.body.insertBefore(document.createElement('aside'), document.body.firstChild);
    vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(200);
    expect(mutation).toHaveBeenCalledTimes(1);

    renderer.reconcile([
      { id: annotationId('first'), range: firstRange, color: 'green' },
      { id: annotationId('added'), range: addedRange, color: 'orange' },
      { id: annotationId('orphan'), range: null, color: 'red' },
    ]);

    expect(renderer.list()).toEqual(['first', 'added', 'orphan']);

    renderer.dispose();
    secondMark?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.body.append(document.createElement('footer'));
    vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(250);

    expect(click).toHaveBeenCalledTimes(1);
    expect(mutation).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('mark[data-annotation-id]')).toHaveLength(0);
  });
});
