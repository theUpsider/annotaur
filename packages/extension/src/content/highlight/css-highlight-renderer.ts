import { ANNOTATION_COLORS, type AnnotationColor } from '@shared/annotation.js';

import type { AnnotationId, HighlightRenderer } from './highlight-types.js';
import type { HighlightReconcileItem, HighlightRenderArgs } from './highlight-types.js';
import { HighlightRendererBase } from './renderer-common.js';

type HighlightRegistry = {
  set(name: string, highlight: Highlight): void;
  delete(name: string): boolean;
  get(name: string): Highlight | undefined;
  has(name: string): boolean;
};

type CssWithHighlights = typeof CSS & { readonly highlights: HighlightRegistry };

type CssHighlightRecord = {
  readonly range: Range;
  readonly color: AnnotationColor;
};

const isCssWithHighlights = (value: unknown): value is CssWithHighlights => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return 'highlights' in value;
};

export const supportsCssHighlights = (doc: Document = document): boolean => {
  const css = doc.defaultView?.CSS;
  return isCssWithHighlights(css) && typeof doc.defaultView?.Highlight === 'function';
};

export class CssHighlightRenderer extends HighlightRendererBase implements HighlightRenderer {
  readonly kind = 'css' as const;
  private readonly css: CssWithHighlights;
  private readonly HighlightCtor: typeof Highlight;
  private readonly rendered = new Map<AnnotationId, CssHighlightRecord>();

  constructor(doc: Document = document) {
    if (!supportsCssHighlights(doc)) {
      throw new Error('CSS Custom Highlight API is not available');
    }
    super(doc);
    this.css = doc.defaultView!.CSS;
    this.HighlightCtor = doc.defaultView!.Highlight;
    this.ensureColorHighlights();
  }

  render(args: HighlightRenderArgs): void {
    this.remove(args.id);
    const cloned = args.range.cloneRange();
    if (args.orphan === true) {
      this.setEntry(args.id, cloned, args.color, true);
      return;
    }
    this.highlightFor(args.color).add(cloned);
    this.rendered.set(args.id, { range: cloned, color: args.color });
    this.setEntry(args.id, cloned, args.color, false);
  }

  remove(id: AnnotationId): void {
    const record = this.rendered.get(id);
    if (record) {
      this.highlightFor(record.color).delete(record.range);
      this.rendered.delete(id);
    }
    this.deleteEntry(id);
  }

  clear(): void {
    for (const color of ANNOTATION_COLORS) {
      this.highlightFor(color).clear();
    }
    this.rendered.clear();
    this.clearBase();
  }

  reconcile(items: readonly HighlightReconcileItem[]): void {
    const nextIds = new Set(items.map((item) => item.id));
    for (const id of [...this.entries.keys()]) {
      if (!nextIds.has(id)) {
        this.remove(id);
      }
    }

    for (const item of items) {
      if (item.range && !item.orphan) {
        this.render({ id: item.id, range: item.range, color: item.color });
      } else if (item.range && item.orphan === true) {
        this.remove(item.id);
        this.setEntry(item.id, item.range.cloneRange(), item.color, true);
      } else {
        this.remove(item.id);
        this.setEntry(item.id, null, item.color, true);
      }
    }
  }

  dispose(): void {
    this.clear();
    for (const color of ANNOTATION_COLORS) {
      this.css.highlights.delete(this.highlightName(color));
    }
    this.disposeBase();
  }

  private ensureColorHighlights(): void {
    for (const color of ANNOTATION_COLORS) {
      const name = this.highlightName(color);
      if (!this.css.highlights.has(name)) {
        this.css.highlights.set(name, new this.HighlightCtor());
      }
    }
  }

  private highlightFor(color: AnnotationColor): Highlight {
    const name = this.highlightName(color);
    const highlight = this.css.highlights.get(name);
    if (highlight) {
      return highlight;
    }
    const created = new this.HighlightCtor();
    this.css.highlights.set(name, created);
    return created;
  }

  private highlightName(color: AnnotationColor): string {
    return `annotaur-${color}`;
  }
}

export const createCssHighlightRenderer = (doc: Document = document): CssHighlightRenderer =>
  new CssHighlightRenderer(doc);
