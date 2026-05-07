// @requirement NFR-001

export type KeyHandler = (event: KeyboardEvent) => void;

const addKeyHandler = (
  target: EventTarget,
  key: string,
  handler: KeyHandler,
  preventDefault = true,
): (() => void) => {
  const listener = (event: Event): void => {
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.key !== key) {
      return;
    }
    if (preventDefault) {
      keyboardEvent.preventDefault();
    }
    handler(keyboardEvent);
  };
  target.addEventListener('keydown', listener);
  return () => target.removeEventListener('keydown', listener);
};

export const onEscape = (target: EventTarget, handler: KeyHandler): (() => void) =>
  addKeyHandler(target, 'Escape', handler);

export const onEnter = (target: EventTarget, handler: KeyHandler): (() => void) =>
  addKeyHandler(target, 'Enter', handler);

export interface ArrowKeyHandlers {
  readonly onUp?: KeyHandler;
  readonly onDown?: KeyHandler;
  readonly onLeft?: KeyHandler;
  readonly onRight?: KeyHandler;
}

export const onArrowKeys = (target: EventTarget, handlers: ArrowKeyHandlers): (() => void) => {
  const listener = (event: Event): void => {
    const keyboardEvent = event as KeyboardEvent;
    const handlerMap: Record<string, KeyHandler | undefined> = {
      ArrowUp: handlers.onUp,
      ArrowDown: handlers.onDown,
      ArrowLeft: handlers.onLeft,
      ArrowRight: handlers.onRight,
    };
    const handler = handlerMap[keyboardEvent.key];
    if (handler === undefined) {
      return;
    }
    keyboardEvent.preventDefault();
    handler(keyboardEvent);
  };
  target.addEventListener('keydown', listener);
  return () => target.removeEventListener('keydown', listener);
};

export interface RovingTabindexOptions {
  readonly selector: string;
  readonly orientation?: 'horizontal' | 'vertical' | 'both';
}

const isEnabledElement = (element: Element): element is HTMLElement => {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true') {
    return false;
  }
  return true;
};

export const arrowKeyRovingTabindex = (
  container: HTMLElement,
  options: RovingTabindexOptions,
): (() => void) => {
  const orientation = options.orientation ?? 'horizontal';

  const items = (): HTMLElement[] =>
    Array.from(container.querySelectorAll(options.selector)).filter(isEnabledElement);

  const setCurrent = (next: HTMLElement): void => {
    for (const item of items()) {
      item.tabIndex = item === next ? 0 : -1;
    }
    next.focus();
  };

  const initialize = (): void => {
    const available = items();
    const active = available.find((item) => item.tabIndex === 0) ?? available[0];
    if (active === undefined) {
      return;
    }
    for (const item of available) {
      item.tabIndex = item === active ? 0 : -1;
    }
  };

  const move = (delta: number): void => {
    const available = items();
    if (available.length === 0) {
      return;
    }
    const currentIndex = Math.max(0, available.indexOf(document.activeElement as HTMLElement));
    const nextIndex = (currentIndex + delta + available.length) % available.length;
    const next = available[nextIndex];
    if (next !== undefined) {
      setCurrent(next);
    }
  };

  const listener = (event: Event): void => {
    const keyboardEvent = event as KeyboardEvent;
    const horizontal = orientation === 'horizontal' || orientation === 'both';
    const vertical = orientation === 'vertical' || orientation === 'both';

    if (
      (keyboardEvent.key === 'ArrowRight' && horizontal) ||
      (keyboardEvent.key === 'ArrowDown' && vertical)
    ) {
      keyboardEvent.preventDefault();
      move(1);
      return;
    }

    if (
      (keyboardEvent.key === 'ArrowLeft' && horizontal) ||
      (keyboardEvent.key === 'ArrowUp' && vertical)
    ) {
      keyboardEvent.preventDefault();
      move(-1);
      return;
    }

    if (keyboardEvent.key === 'Home' || keyboardEvent.key === 'End') {
      keyboardEvent.preventDefault();
      const available = items();
      const target = keyboardEvent.key === 'Home' ? available[0] : available.at(-1);
      if (target !== undefined) {
        setCurrent(target);
      }
    }
  };

  initialize();
  container.addEventListener('keydown', listener);
  return () => container.removeEventListener('keydown', listener);
};
