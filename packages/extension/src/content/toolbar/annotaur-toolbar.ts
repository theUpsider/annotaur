import { ANNOTATION_COLORS, isAnnotationColor, type AnnotationColor } from '@shared/annotation.js';

import { computeToolbarPosition } from './positioning.js';
import { toolbarStyles } from './styles.js';

export type AnnotaurToolbarEventMap = {
  readonly color: AnnotationColor;
  readonly note: string;
  readonly close: undefined;
  readonly 'save-note': string;
};

export type AnnotaurToolbarListener<TEvent extends keyof AnnotaurToolbarEventMap> = (
  detail: AnnotaurToolbarEventMap[TEvent],
) => void;

export type AnnotationToolbarElement = HTMLElement & {
  showAt(rect: DOMRect, opts?: { readonly defaultColor?: AnnotationColor }): void;
  hide(): void;
  openNoteEditor(): void;
  on<TEvent extends keyof AnnotaurToolbarEventMap>(
    event: TEvent,
    handler: AnnotaurToolbarListener<TEvent>,
  ): () => void;
};

type ToolbarOptions = {
  readonly defaultColor?: AnnotationColor;
};

const TAG_NAME = 'annotaur-toolbar';
const DEFAULT_SIZE = { width: 312, height: 48 } as const;

export class AnnotaurToolbar extends HTMLElement {
  private readonly root: ShadowRoot;
  private readonly listeners = new Map<
    keyof AnnotaurToolbarEventMap,
    Set<(detail: never) => void>
  >();
  private readonly eventAbort = new AbortController();
  private readonly noteEditor: HTMLElement;
  private readonly noteText: HTMLTextAreaElement;
  private readonly defaultColorButton: HTMLButtonElement;
  private defaultColor: AnnotationColor = 'yellow';

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.root.innerHTML = this.renderMarkup();
    this.noteEditor = this.requireElement<HTMLElement>('.note-editor');
    this.noteText = this.requireElement<HTMLTextAreaElement>('textarea');
    this.defaultColorButton = this.requireElement<HTMLButtonElement>('[data-action="note"]');
    this.wireEvents();
  }

  connectedCallback(): void {
    this.setAttribute('role', 'toolbar');
    this.setAttribute('aria-label', 'Annotaur annotation toolbar');
  }

  showAt(rect: DOMRect, opts: ToolbarOptions = {}): void {
    this.defaultColor = opts.defaultColor ?? this.defaultColor;
    this.defaultColorButton.setAttribute(
      'aria-label',
      `Add note with ${this.defaultColor} highlight`,
    );
    const size = this.measureToolbar();
    const viewport = {
      width: this.ownerDocument.defaultView?.innerWidth ?? 1024,
      height: this.ownerDocument.defaultView?.innerHeight ?? 768,
      scrollX: this.ownerDocument.defaultView?.scrollX ?? 0,
      scrollY: this.ownerDocument.defaultView?.scrollY ?? 0,
    };
    const position = computeToolbarPosition(rect, size, viewport);
    this.style.left = `${position.left}px`;
    this.style.top = `${position.top}px`;
    this.dataset.visible = 'true';
  }

  hide(): void {
    this.dataset.visible = 'false';
    this.closeNoteEditor();
    this.emit('close', undefined);
  }

  on<TEvent extends keyof AnnotaurToolbarEventMap>(
    event: TEvent,
    handler: AnnotaurToolbarListener<TEvent>,
  ): () => void {
    const handlers = this.listeners.get(event) ?? new Set<(detail: never) => void>();
    handlers.add(handler);
    this.listeners.set(event, handlers);
    return () => {
      handlers.delete(handler);
    };
  }

  openNoteEditor(): void {
    this.noteEditor.dataset.open = 'true';
    this.noteText.focus();
  }

  disconnectedCallback(): void {
    this.eventAbort.abort();
    this.listeners.clear();
  }

  private renderMarkup(): string {
    return `
      <style>${toolbarStyles}</style>
      <div class="shell">
        ${ANNOTATION_COLORS.map(
          (color) =>
            `<button type="button" class="color" data-color="${color}" aria-label="Highlight ${color}"></button>`,
        ).join('')}
        <button type="button" class="action" data-action="note" aria-label="Add note with yellow highlight">Note</button>
        <button type="button" class="close" data-action="close" aria-label="Close annotation toolbar">✕</button>
      </div>
      <div class="note-editor" aria-label="Annotation note editor">
        <textarea role="textbox" aria-label="Annotation note"></textarea>
        <div class="note-actions">
          <button type="button" class="action" data-action="save-note" aria-label="Save annotation note">Save</button>
        </div>
      </div>
    `;
  }

  private wireEvents(): void {
    const options = { signal: this.eventAbort.signal };
    this.root.addEventListener('click', (event) => this.handleClick(event), options);
    this.root.addEventListener(
      'keydown',
      (event) => {
        if (event instanceof KeyboardEvent) {
          this.handleKeydown(event);
        }
      },
      options,
    );
  }

  private handleClick(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!(target instanceof HTMLButtonElement)) {
      return;
    }

    const color = target.dataset.color;
    if (isAnnotationColor(color)) {
      this.emitDom('annotaur:color', color);
      this.emit('color', color);
      return;
    }

    const action = target.dataset.action;
    if (action === 'note') {
      this.openNoteEditor();
      this.emitDom('annotaur:note', '');
      this.emit('note', '');
      return;
    }

    if (action === 'save-note') {
      const text = this.noteText.value;
      this.emitDom('annotaur:save-note', text);
      this.emit('save-note', text);
      this.closeNoteEditor();
      return;
    }

    if (action === 'close') {
      this.hide();
    }
  }

  private handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.hide();
      return;
    }

    const buttons = this.focusableButtons();
    const active = this.root.activeElement;
    if (event.key === 'Tab' && active instanceof HTMLButtonElement) {
      event.preventDefault();
      const direction = event.shiftKey ? -1 : 1;
      const current = buttons.indexOf(active);
      const next = (current + direction + buttons.length) % buttons.length;
      buttons[next]?.focus();
      return;
    }

    if (event.key === 'Enter' && active instanceof HTMLButtonElement) {
      event.preventDefault();
      active.click();
    }
  }

  private closeNoteEditor(): void {
    this.noteEditor.dataset.open = 'false';
  }

  private focusableButtons(): HTMLButtonElement[] {
    return [...this.root.querySelectorAll<HTMLButtonElement>('button')];
  }

  private measureToolbar(): { readonly width: number; readonly height: number } {
    const shell = this.requireElement<HTMLElement>('.shell');
    const rect = shell.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0
      ? { width: rect.width, height: rect.height }
      : DEFAULT_SIZE;
  }

  private requireElement<TElement extends Element>(selector: string): TElement {
    const element = this.root.querySelector<TElement>(selector);
    if (!element) {
      throw new Error(`Annotaur toolbar missing element: ${selector}`);
    }
    return element;
  }

  private emit<TEvent extends keyof AnnotaurToolbarEventMap>(
    event: TEvent,
    detail: AnnotaurToolbarEventMap[TEvent],
  ): void {
    const handlers = this.listeners.get(event);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      handler(detail as never);
    }
  }

  private emitDom<TDetail>(type: string, detail: TDetail): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }
}

export const registerAnnotaurToolbar = (): typeof AnnotaurToolbar => {
  if (!customElements.get(TAG_NAME)) {
    customElements.define(TAG_NAME, AnnotaurToolbar);
  }
  return customElements.get(TAG_NAME) as typeof AnnotaurToolbar;
};
