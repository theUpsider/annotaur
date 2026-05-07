import { afterEach, describe, expect, it, vi } from 'vitest';

import { DebouncedMutationObserver } from './mutation-observer.js';

describe('DebouncedMutationObserver', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('debounces mutation records once per 200ms window', async () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const observer = new DebouncedMutationObserver(document, callback, 200);
    observer.start();

    document.body.append(document.createElement('span'));
    document.body.append(document.createElement('em'));
    vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(199);
    expect(callback).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(callback).toHaveBeenCalledTimes(1);
    const records = callback.mock.calls[0]?.[0] as readonly MutationRecord[] | undefined;
    expect(records?.length).toBeGreaterThanOrEqual(1);
    observer.stop();
  });

  it('ignores duplicate start and cancels pending work on stop', async () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const observer = new DebouncedMutationObserver(document, callback, 200);
    observer.start();
    observer.start();

    document.body.append(document.createElement('span'));
    vi.runAllTicks();
    observer.stop();
    await vi.advanceTimersByTimeAsync(250);

    expect(callback).not.toHaveBeenCalled();
  });

  it('does not start without a body element', () => {
    const doc = document.implementation.createHTMLDocument('empty');
    doc.body.remove();
    const callback = vi.fn();
    const observer = new DebouncedMutationObserver(doc, callback, 200);

    observer.start();
    observer.stop();

    expect(callback).not.toHaveBeenCalled();
  });
});
