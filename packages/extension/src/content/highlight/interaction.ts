import type { AnnotationId } from '@shared/ids.js';

import type { HighlightEvent } from './highlight-types.js';
import { HIGHLIGHT_CLASS, HIGHLIGHT_DATA_ATTRIBUTE } from './style-injector.js';

export type InteractionHandler = (event: HighlightEvent) => void;

const isElement = (target: EventTarget | null): target is Element => target instanceof Element;

const eventType = (event: MouseEvent): 'hover' | 'click' | null => {
  if (event.type === 'mousemove') {
    return 'hover';
  }
  if (event.type === 'click') {
    return 'click';
  }
  return null;
};

export const closestHighlightElement = (target: EventTarget | null): HTMLElement | null => {
  if (!isElement(target)) {
    return null;
  }

  const element = target.closest<HTMLElement>(`.${HIGHLIGHT_CLASS}[${HIGHLIGHT_DATA_ATTRIBUTE}]`);
  return element;
};

export class HighlightInteractionDelegator {
  private readonly handlers = new Set<InteractionHandler>();
  private listening = false;

  constructor(private readonly doc: Document) {}

  add(handler: InteractionHandler): () => void {
    this.handlers.add(handler);
    this.start();
    return () => {
      this.handlers.delete(handler);
      if (this.handlers.size === 0) {
        this.stop();
      }
    };
  }

  stop(): void {
    if (!this.listening) {
      return;
    }
    this.doc.removeEventListener('mousemove', this.handleMouseEvent);
    this.doc.removeEventListener('click', this.handleMouseEvent);
    this.listening = false;
  }

  private start(): void {
    if (this.listening) {
      return;
    }
    this.doc.addEventListener('mousemove', this.handleMouseEvent);
    this.doc.addEventListener('click', this.handleMouseEvent);
    this.listening = true;
  }

  private readonly handleMouseEvent = (event: MouseEvent): void => {
    const type = eventType(event);
    const element = closestHighlightElement(event.target);
    const id = element?.dataset.annotationId;
    if (!type || !element || !id) {
      return;
    }

    const highlightEvent: HighlightEvent = {
      id: id as AnnotationId,
      type,
      clientX: event.clientX,
      clientY: event.clientY,
      targetRect: element.getBoundingClientRect(),
    };

    for (const handler of this.handlers) {
      handler(highlightEvent);
    }
  };
}
