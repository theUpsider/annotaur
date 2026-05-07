// @requirement NFR-001

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'iframe',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]',
].join(',');

const isHiddenByStyle = (element: HTMLElement): boolean => {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  return style?.display === 'none' || style?.visibility === 'hidden';
};

const hasInertAncestor = (element: HTMLElement, boundary: HTMLElement): boolean => {
  let current: HTMLElement | null = element;
  while (current !== null && current !== boundary.parentElement) {
    if (current.hasAttribute('inert')) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
};

const isFocusable = (element: Element, boundary: HTMLElement): element is HTMLElement => {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (
    element.tabIndex < 0 ||
    element.hasAttribute('disabled') ||
    element.getAttribute('aria-disabled') === 'true'
  ) {
    return false;
  }
  if (hasInertAncestor(element, boundary) || isHiddenByStyle(element)) {
    return false;
  }
  return true;
};

export class FocusTrap {
  readonly element: HTMLElement;
  #active = false;
  #previousActive: Element | null = null;
  #keydownListener: ((event: KeyboardEvent) => void) | null = null;
  #focusinListener: ((event: FocusEvent) => void) | null = null;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  activate(): void {
    if (this.#active) {
      return;
    }
    this.#active = true;
    this.#previousActive = this.element.ownerDocument.activeElement;
    this.#keydownListener = (event) => this.#handleKeydown(event);
    // Decision: use focusin boundary detection instead of sentinels so dialog markup remains lean.
    this.#focusinListener = (event) => this.#handleFocusin(event);
    this.element.addEventListener('keydown', this.#keydownListener);
    this.element.ownerDocument.addEventListener('focusin', this.#focusinListener);

    const first = this.#focusables()[0];
    first?.focus();
  }

  deactivate(): void {
    if (!this.#active) {
      return;
    }
    this.#active = false;
    if (this.#keydownListener !== null) {
      this.element.removeEventListener('keydown', this.#keydownListener);
    }
    if (this.#focusinListener !== null) {
      this.element.ownerDocument.removeEventListener('focusin', this.#focusinListener);
    }
    const prior = this.#previousActive;
    this.#keydownListener = null;
    this.#focusinListener = null;
    this.#previousActive = null;
    if (prior instanceof HTMLElement && prior.isConnected) {
      prior.focus();
    }
  }

  #focusables(): HTMLElement[] {
    return Array.from(this.element.querySelectorAll(FOCUSABLE_SELECTOR)).filter((node) =>
      isFocusable(node, this.element),
    );
  }

  #handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }
    const focusables = this.#focusables();
    if (focusables.length === 0) {
      return;
    }
    const first = focusables[0]!;
    const last = focusables[focusables.length - 1]!;
    const active = this.element.ownerDocument.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  #handleFocusin(event: FocusEvent): void {
    if (!this.#active || event.target === null || this.element.contains(event.target as Node)) {
      return;
    }
    const first = this.#focusables()[0];
    first?.focus();
  }
}
