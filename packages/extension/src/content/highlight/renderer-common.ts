import type { AnnotationColor, AnnotationId } from './highlight-types.js';
import type {
  HighlightEvent,
  HighlightEventFor,
  HighlightEventHandler,
  HighlightEventType,
  HighlightMutationEvent,
} from './highlight-types.js';
import { HighlightInteractionDelegator } from './interaction.js';
import { DebouncedMutationObserver } from './mutation-observer.js';
import { injectHighlightStyles, removeHighlightStyles } from './style-injector.js';

type RenderedEntry = {
  readonly id: AnnotationId;
  readonly range: Range | null;
  readonly color: AnnotationColor;
  readonly orphan: boolean;
  readonly order: number;
};

export class HighlightRendererBase {
  protected readonly entries = new Map<AnnotationId, RenderedEntry>();
  private sequence = 0;
  private readonly clickHandlers = new Set<HighlightEventHandler<'click'>>();
  private readonly hoverHandlers = new Set<HighlightEventHandler<'hover'>>();
  private readonly mutationHandlers = new Set<HighlightEventHandler<'mutation'>>();
  private readonly interaction: HighlightInteractionDelegator;
  private readonly observer: DebouncedMutationObserver;
  private removeInteraction: (() => void) | null = null;

  constructor(protected readonly doc: Document) {
    injectHighlightStyles(doc);
    this.interaction = new HighlightInteractionDelegator(doc);
    this.observer = new DebouncedMutationObserver(doc, (records) => {
      this.emitMutation({ type: 'mutation', records });
    });
    this.observer.start();
  }

  list(): readonly AnnotationId[] {
    const positioned = [...this.entries.values()].map((entry, index) => ({ entry, index }));
    positioned.sort(
      (left, right) => this.compareEntries(left.entry, right.entry) || left.index - right.index,
    );
    return positioned.map(({ entry }) => entry.id);
  }

  on<TEvent extends HighlightEventType>(
    event: TEvent,
    handler: HighlightEventHandler<TEvent>,
  ): () => void {
    if (event === 'click') {
      return this.addMouseHandler(this.clickHandlers, handler as HighlightEventHandler<'click'>);
    }
    if (event === 'hover') {
      return this.addMouseHandler(this.hoverHandlers, handler as HighlightEventHandler<'hover'>);
    }

    this.mutationHandlers.add(handler as HighlightEventHandler<'mutation'>);
    return () => {
      this.mutationHandlers.delete(handler as HighlightEventHandler<'mutation'>);
    };
  }

  clearBase(): void {
    this.entries.clear();
  }

  disposeBase(): void {
    this.removeInteraction?.();
    this.removeInteraction = null;
    this.clickHandlers.clear();
    this.hoverHandlers.clear();
    this.mutationHandlers.clear();
    this.observer.stop();
    removeHighlightStyles(this.doc);
  }

  protected setEntry(
    id: AnnotationId,
    range: Range | null,
    color: AnnotationColor,
    orphan: boolean,
  ): void {
    this.entries.set(id, { id, range, color, orphan, order: this.sequence });
    this.sequence += 1;
  }

  protected deleteEntry(id: AnnotationId): void {
    this.entries.delete(id);
  }

  private addMouseHandler<TEvent extends 'click' | 'hover'>(
    handlers: Set<HighlightEventHandler<TEvent>>,
    handler: HighlightEventHandler<TEvent>,
  ): () => void {
    handlers.add(handler);
    this.ensureInteraction();
    return () => {
      handlers.delete(handler);
      this.stopInteractionIfUnused();
    };
  }

  private ensureInteraction(): void {
    if (this.removeInteraction) {
      return;
    }
    this.removeInteraction = this.interaction.add((event) => {
      if (event.type === 'click') {
        this.emitMouse(this.clickHandlers, event);
      } else {
        this.emitMouse(this.hoverHandlers, event);
      }
    });
  }

  private stopInteractionIfUnused(): void {
    if (this.clickHandlers.size > 0 || this.hoverHandlers.size > 0) {
      return;
    }
    this.removeInteraction?.();
    this.removeInteraction = null;
  }

  private emitMouse<TEvent extends 'click' | 'hover'>(
    handlers: ReadonlySet<HighlightEventHandler<TEvent>>,
    event: HighlightEvent,
  ): void {
    for (const handler of handlers) {
      handler(event as HighlightEventFor<TEvent>);
    }
  }

  private emitMutation(event: HighlightMutationEvent): void {
    for (const handler of this.mutationHandlers) {
      handler(event);
    }
  }

  private compareEntries(left: RenderedEntry, right: RenderedEntry): number {
    if (left.range && right.range) {
      const startComparison = left.range.comparePoint(
        right.range.startContainer,
        right.range.startOffset,
      );
      if (startComparison !== 0) {
        return startComparison;
      }
      const endComparison = left.range.comparePoint(
        right.range.endContainer,
        right.range.endOffset,
      );
      return endComparison || left.order - right.order;
    }
    if (left.range) {
      return -1;
    }
    if (right.range) {
      return 1;
    }
    return 0;
  }
}
