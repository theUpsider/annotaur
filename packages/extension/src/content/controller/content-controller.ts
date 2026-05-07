import type { Annotation, AnnotationColor } from '@shared/annotation.js';
import { documentId } from '@shared/ids.js';
import type { BackgroundRequest } from '@shared/messages.js';

import type { describeRange, resolveAnchor } from '../anchoring/index.js';
import type { HighlightEvent, HighlightRenderer } from '../highlight/index.js';
import type { AnnotationToolbarElement } from '../toolbar/annotaur-toolbar.js';
import type { BackgroundEventBus } from './background-event-bus.js';
import type { MessagingClient } from './messaging-client.js';

export interface ContentControllerDeps {
  readonly messaging: MessagingClient;
  readonly backgroundEvents: BackgroundEventBus;
  readonly renderer: HighlightRenderer;
  readonly toolbar: AnnotationToolbarElement;
  readonly document: Document;
  readonly anchoring: {
    readonly describe: typeof describeRange;
    readonly resolve: typeof resolveAnchor;
  };
  readonly canonicalizeUrl: (url: string) => string;
}

const SELECTION_DEBOUNCE_MS = 80;
const CONTENT_DOCUMENT_ID = documentId('doc_content_page');

export class ContentController {
  private readonly disposers: Array<() => void> = [];
  private readonly annotations = new Map<Annotation['id'], Annotation>();
  private defaultColor: AnnotationColor = 'yellow';
  private selectionTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(private readonly deps: ContentControllerDeps) {}

  async init(): Promise<void> {
    this.ensureToolbarAttached();
    const meta = await this.deps.messaging.request({
      type: 'meta.get',
      requestId: this.requestId('meta'),
    });
    this.defaultColor = meta.defaultColor;

    const url = this.currentUrl();
    const listed = await this.deps.messaging.request({
      type: 'annotations.list',
      requestId: this.requestId('list'),
      url,
    });
    for (const annotation of listed.annotations) {
      this.annotations.set(annotation.id, annotation);
      this.renderAnnotation(annotation);
    }

    this.subscribeToolbar();
    this.subscribeSelection();
    this.subscribeBackgroundEvents();
    this.subscribeRenderer();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.selectionTimer) {
      clearTimeout(this.selectionTimer);
      this.selectionTimer = null;
    }
    for (const dispose of this.disposers.splice(0)) {
      dispose();
    }
    this.deps.renderer.dispose();
    this.deps.backgroundEvents.dispose();
    this.deps.toolbar.remove();
  }

  private subscribeToolbar(): void {
    this.disposers.push(
      this.deps.toolbar.on('color', (color) => void this.createFromSelection(color)),
    );
    this.disposers.push(this.deps.toolbar.on('note', () => void this.createNoteFromSelection()));
    this.disposers.push(
      this.deps.toolbar.on('save-note', (text) => void this.savePendingNote(text)),
    );
    this.disposers.push(this.deps.toolbar.on('close', () => undefined));
  }

  private subscribeSelection(): void {
    const schedule = () => this.scheduleSelectionUpdate();
    this.deps.document.addEventListener('selectionchange', schedule);
    this.deps.document.addEventListener('mouseup', schedule);
    this.deps.document.addEventListener('keydown', this.handleDocumentKeydown);
    this.deps.document.addEventListener('mousedown', this.handleDocumentMousedown, true);
    this.disposers.push(() => {
      this.deps.document.removeEventListener('selectionchange', schedule);
      this.deps.document.removeEventListener('mouseup', schedule);
      this.deps.document.removeEventListener('keydown', this.handleDocumentKeydown);
      this.deps.document.removeEventListener('mousedown', this.handleDocumentMousedown, true);
    });
  }

  private subscribeBackgroundEvents(): void {
    this.disposers.push(
      this.deps.backgroundEvents.on('annotation.created', (event) =>
        this.upsertAnnotation(event.annotation),
      ),
      this.deps.backgroundEvents.on('annotation.updated', (event) =>
        this.upsertAnnotation(event.annotation),
      ),
      this.deps.backgroundEvents.on('annotation.deleted', (event) =>
        this.deleteAnnotation(event.id),
      ),
      this.deps.backgroundEvents.on(
        'command.create-annotation',
        () => void this.createFromSelection(this.defaultColor),
      ),
      this.deps.backgroundEvents.on('command.toggle-sidepanel', () => undefined),
    );
  }

  private subscribeRenderer(): void {
    this.disposers.push(
      this.deps.renderer.on('click', (event) => {
        void this.deps.messaging.emit(this.highlightActivated(event));
      }),
      this.deps.renderer.on('hover', () => undefined),
    );
  }

  private scheduleSelectionUpdate(): void {
    if (this.selectionTimer) {
      clearTimeout(this.selectionTimer);
    }
    // Decision: 80ms debounce smooths selectionchange bursts without making toolbar feel laggy.
    this.selectionTimer = setTimeout(() => {
      this.selectionTimer = null;
      this.updateToolbarForSelection();
    }, SELECTION_DEBOUNCE_MS);
  }

  private updateToolbarForSelection(): void {
    const range = this.currentRange();
    if (!range) {
      this.deps.toolbar.hide();
      return;
    }
    this.deps.toolbar.showAt(this.selectionRect(range), { defaultColor: this.defaultColor });
  }

  private async createFromSelection(color: AnnotationColor): Promise<Annotation | null> {
    const range = this.currentRange();
    if (!range) {
      return null;
    }
    const response = await this.deps.messaging.request({
      type: 'annotations.create',
      requestId: this.requestId('create'),
      input: this.createInput(range, color, 'highlight'),
    });
    return response.annotation;
  }

  private async createNoteFromSelection(): Promise<void> {
    const created = await this.createFromSelection(this.defaultColor);
    if (created) {
      this.pendingNoteId = created.id;
      this.deps.toolbar.openNoteEditor();
    }
  }

  private pendingNoteId: Annotation['id'] | null = null;

  private async savePendingNote(text: string): Promise<void> {
    if (this.pendingNoteId === null) {
      return;
    }
    await this.deps.messaging.request({
      type: 'annotations.update',
      requestId: this.requestId('update-note'),
      id: this.pendingNoteId,
      patch: { note: text, kind: 'note' },
    });
    this.pendingNoteId = null;
  }

  private createInput(
    range: Range,
    color: AnnotationColor,
    kind: 'highlight' | 'note',
  ): Extract<BackgroundRequest, { readonly type: 'annotations.create' }>['input'] {
    return {
      documentId: CONTENT_DOCUMENT_ID,
      url: this.currentUrl(),
      title: this.deps.document.title || this.currentUrl(),
      selectedText: range.toString(),
      anchors: this.deps.anchoring.describe(range, this.deps.document),
      color,
      kind,
    };
  }

  private upsertAnnotation(annotation: Annotation): void {
    this.annotations.set(annotation.id, annotation);
    this.renderAnnotation(annotation);
  }

  private deleteAnnotation(id: Annotation['id']): void {
    this.annotations.delete(id);
    this.deps.renderer.remove(id);
  }

  private renderAnnotation(annotation: Annotation): void {
    const resolved = this.deps.anchoring.resolve(annotation.anchors, this.deps.document);
    if (resolved) {
      this.deps.renderer.render({
        id: annotation.id,
        range: resolved.range,
        color: annotation.color,
      });
      return;
    }
    const fallbackRange = this.deps.document.createRange();
    this.deps.renderer.reconcile(
      [...this.annotations.values()].map((item) => {
        const resolvedItem = this.deps.anchoring.resolve(item.anchors, this.deps.document);
        return resolvedItem
          ? { id: item.id, range: resolvedItem.range, color: item.color }
          : {
              id: item.id,
              range: item.id === annotation.id ? fallbackRange : null,
              color: item.color,
              orphan: true,
            };
      }),
    );
  }

  private currentRange(): Range | null {
    const selection = this.deps.document.defaultView?.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return null;
    }
    const range = selection.getRangeAt(0);
    return range.toString().trim().length > 0 ? range : null;
  }

  private selectionRect(range: Range): DOMRect {
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return rect;
    }
    const fallback = range.getClientRects()[0];
    return fallback ? DOMRect.fromRect(fallback) : new DOMRect(0, 0, 1, 1);
  }

  private currentUrl(): string {
    return this.deps.canonicalizeUrl(this.deps.document.location.href);
  }

  private ensureToolbarAttached(): void {
    if (!this.deps.toolbar.isConnected) {
      this.deps.document.body.append(this.deps.toolbar);
    }
  }

  private readonly handleDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      this.deps.toolbar.hide();
    }
  };

  private readonly handleDocumentMousedown = (event: MouseEvent): void => {
    const path = event.composedPath();
    if (!path.includes(this.deps.toolbar)) {
      this.deps.toolbar.hide();
    }
  };

  private highlightActivated(event: HighlightEvent) {
    const { x, y, width, height } = event.targetRect;
    return {
      type: 'highlight.activated' as const,
      id: event.id,
      clientX: event.clientX,
      clientY: event.clientY,
      targetRect: { x, y, width, height },
    };
  }

  private requestId(prefix: string): string {
    return `content-${prefix}-${crypto.randomUUID()}`;
  }
}
