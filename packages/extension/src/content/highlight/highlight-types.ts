import type { AnnotationColor } from '@shared/annotation.js';
import type { AnnotationId } from '@shared/ids.js';

export type { AnnotationColor } from '@shared/annotation.js';
export type { AnnotationId } from '@shared/ids.js';

export type HighlightRenderArgs = {
  readonly id: AnnotationId;
  readonly range: Range;
  readonly color: AnnotationColor;
  readonly orphan?: boolean;
};

export type HighlightReconcileItem = {
  readonly id: AnnotationId;
  readonly range: Range | null;
  readonly color: AnnotationColor;
  readonly orphan?: boolean;
};

export type HighlightEventType = 'hover' | 'click' | 'mutation';

export type HighlightEvent = {
  readonly id: AnnotationId;
  readonly type: 'hover' | 'click';
  readonly clientX: number;
  readonly clientY: number;
  readonly targetRect: DOMRect;
};

export type HighlightMutationEvent = {
  readonly type: 'mutation';
  readonly records: readonly MutationRecord[];
};

export type HighlightEventFor<TEvent extends HighlightEventType> = TEvent extends 'mutation'
  ? HighlightMutationEvent
  : HighlightEvent;

export type HighlightEventHandler<TEvent extends HighlightEventType> = (
  event: HighlightEventFor<TEvent>,
) => void;

export interface HighlightRenderer {
  render(args: HighlightRenderArgs): void;
  remove(id: AnnotationId): void;
  clear(): void;
  list(): readonly AnnotationId[];
  on<TEvent extends HighlightEventType>(
    event: TEvent,
    handler: HighlightEventHandler<TEvent>,
  ): () => void;
  reconcile(items: readonly HighlightReconcileItem[]): void;
  dispose(): void;
}

export type HighlightRendererKind = 'css' | 'wrap';

export type HighlightRendererDebug = HighlightRenderer & {
  readonly kind: HighlightRendererKind;
};
