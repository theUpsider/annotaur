import { afterEach, describe, expect, it, vi } from 'vitest';

import { HighlightInteractionDelegator, closestHighlightElement } from './interaction.js';

describe('HighlightInteractionDelegator', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('maps mousemove over wrapped elements to hover events', () => {
    document.body.innerHTML =
      '<p><mark class="annotaur-highlight" data-annotation-id="a1">Hello</mark></p>';
    const mark = document.querySelector('mark');
    expect(mark).toBeInstanceOf(HTMLElement);
    const rect = new DOMRect(1, 2, 3, 4);
    vi.spyOn(mark as HTMLElement, 'getBoundingClientRect').mockReturnValue(rect);
    const handler = vi.fn();
    const delegator = new HighlightInteractionDelegator(document);
    delegator.add(handler);

    mark?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 12, clientY: 34 }));

    expect(handler).toHaveBeenCalledWith({
      id: 'a1',
      type: 'hover',
      clientX: 12,
      clientY: 34,
      targetRect: rect,
    });
    delegator.stop();
  });

  it('maps click and supports unsubscribe plus non-highlight targets', () => {
    document.body.innerHTML =
      '<p><mark class="annotaur-highlight" data-annotation-id="a2"><span>x</span></mark><b>y</b></p>';
    const span = document.querySelector('span');
    const bold = document.querySelector('b');
    const handler = vi.fn();
    const delegator = new HighlightInteractionDelegator(document);
    const off = delegator.add(handler);

    span?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 3, clientY: 4 }));
    bold?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    off();
    span?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]?.[0]).toMatchObject({ id: 'a2', type: 'click' });
    expect(closestHighlightElement(null)).toBeNull();
  });

  it('ignores unsupported mouse event types', () => {
    document.body.innerHTML = '<mark class="annotaur-highlight" data-annotation-id="a3">x</mark>';
    const mark = document.querySelector('mark');
    const handler = vi.fn();
    const delegator = new HighlightInteractionDelegator(document);
    delegator.add(handler);

    mark?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(handler).not.toHaveBeenCalled();
    delegator.stop();
  });
});
