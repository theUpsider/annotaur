// @requirement NFR-001

import { injectVisuallyHidden } from './visually-hidden.js';

export type LiveRegionPriority = 'polite' | 'assertive';

export class LiveRegion {
  readonly element: HTMLDivElement;
  #pendingToken = 0;

  constructor(parent: HTMLElement = document.body) {
    injectVisuallyHidden(parent.ownerDocument);
    this.element = parent.ownerDocument.createElement('div');
    this.element.className = 'annotaur-visually-hidden';
    this.element.setAttribute('aria-live', 'polite');
    this.element.setAttribute('aria-atomic', 'true');
    parent.append(this.element);
  }

  announce(text: string, priority: LiveRegionPriority = 'polite'): void {
    const token = ++this.#pendingToken;
    this.element.setAttribute('aria-live', priority);
    this.element.textContent = '';

    queueMicrotask(() => {
      if (token !== this.#pendingToken || !this.element.isConnected) {
        return;
      }
      this.element.textContent = text;
      if (priority === 'assertive') {
        queueMicrotask(() => {
          if (token === this.#pendingToken && this.element.isConnected) {
            this.element.setAttribute('aria-live', 'polite');
          }
        });
      }
    });
  }

  dispose(): void {
    this.#pendingToken++;
    this.element.remove();
  }
}
