import type { AnnotationColor, AnnotationId, HighlightRenderer } from './highlight-types.js';
import type { HighlightReconcileItem, HighlightRenderArgs } from './highlight-types.js';
import { HighlightRendererBase } from './renderer-common.js';
import {
  HIGHLIGHT_CLASS,
  HIGHLIGHT_DATA_ATTRIBUTE,
  HIGHLIGHT_ORPHAN_CLASS,
} from './style-injector.js';

type WrappedRecord = {
  readonly marks: readonly HTMLElement[];
};

type TextOffsets = { readonly start: number; readonly end: number };

const isTextNode = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE;

const textNodesIn = (root: Node, doc: Document): Text[] => {
  const nodes: Text[] = [];
  if (isTextNode(root)) {
    nodes.push(root);
    return nodes;
  }

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (isTextNode(node) && node.data.length > 0) {
      nodes.push(node);
    }
    node = walker.nextNode();
  }
  return nodes;
};

const rangeIntersectsText = (range: Range, text: Text): boolean => {
  if (text.data.length === 0) {
    return false;
  }
  return range.intersectsNode(text);
};

const fragmentOffsets = (range: Range, text: Text): { start: number; end: number } | null => {
  if (!rangeIntersectsText(range, text)) {
    return null;
  }

  const start = range.startContainer === text ? range.startOffset : 0;
  const end = range.endContainer === text ? range.endOffset : text.data.length;
  return start < end ? { start, end } : null;
};

const normalizeAround = (node: Node): void => {
  const parent = node.parentNode;
  if (parent) {
    parent.normalize();
  }
};

export class WrapHighlightRenderer extends HighlightRendererBase implements HighlightRenderer {
  readonly kind = 'wrap' as const;
  private readonly wrapped = new Map<AnnotationId, WrappedRecord>();

  render(args: HighlightRenderArgs): void {
    this.removeWrapped(args.id, false);
    this.deleteEntry(args.id);
    if (args.orphan === true) {
      this.setEntry(args.id, args.range.cloneRange(), args.color, true);
      return;
    }
    const marks = this.wrapRange(args.id, args.range, args.color, false);
    this.wrapped.set(args.id, { marks });
    this.setEntry(args.id, args.range.cloneRange(), args.color, false);
  }

  remove(id: AnnotationId): void {
    this.removeWrapped(id, true);
    this.deleteEntry(id);
  }

  private removeWrapped(id: AnnotationId, normalizeText: boolean): void {
    const record = this.wrapped.get(id);
    if (record) {
      for (const mark of record.marks) {
        this.unwrap(mark, normalizeText);
      }
      this.wrapped.delete(id);
    }
  }

  clear(): void {
    for (const id of [...this.wrapped.keys()]) {
      this.remove(id);
    }
    this.clearBase();
  }

  reconcile(items: readonly HighlightReconcileItem[]): void {
    const materialized = items.map((item) => ({
      item,
      offsets: item.range ? offsetsForRange(item.range, this.doc) : null,
    }));

    for (const id of [...this.entries.keys()]) {
      this.removeWrapped(id, false);
      this.deleteEntry(id);
    }

    for (const { item, offsets } of materialized) {
      const range = offsets ? rangeForOffsets(offsets, this.doc) : null;
      if (range && !item.orphan) {
        this.render({ id: item.id, range, color: item.color });
      } else if (range && item.orphan === true) {
        this.remove(item.id);
        this.setEntry(item.id, range.cloneRange(), item.color, true);
      } else {
        this.remove(item.id);
        this.setEntry(item.id, null, item.color, true);
      }
    }
  }

  dispose(): void {
    this.clear();
    this.disposeBase();
  }

  private wrapRange(
    id: AnnotationId,
    range: Range,
    color: AnnotationColor,
    orphan: boolean,
  ): HTMLElement[] {
    const marks: HTMLElement[] = [];
    const texts = textNodesIn(range.commonAncestorContainer, this.doc);
    for (const text of texts) {
      const offsets = fragmentOffsets(range, text);
      if (!offsets) {
        continue;
      }
      const fragment = this.doc.createRange();
      fragment.setStart(text, offsets.start);
      fragment.setEnd(text, offsets.end);
      const mark = this.doc.createElement('mark');
      mark.className = `${HIGHLIGHT_CLASS} annotaur-color-${color}${orphan ? ` ${HIGHLIGHT_ORPHAN_CLASS}` : ''}`;
      mark.dataset.annotationId = id;
      mark.setAttribute(HIGHLIGHT_DATA_ATTRIBUTE, id);
      fragment.surroundContents(mark);
      marks.push(mark);
    }
    return marks;
  }

  private unwrap(mark: HTMLElement, normalizeText: boolean): void {
    if (!mark.parentNode) {
      return;
    }
    const parent = mark.parentNode;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    if (normalizeText) {
      normalizeAround(parent);
    }
  }
}

export const createWrapHighlightRenderer = (doc: Document = document): WrapHighlightRenderer =>
  new WrapHighlightRenderer(doc);

const offsetsForRange = (range: Range, doc: Document): TextOffsets | null => {
  let position = 0;
  let start: number | null = null;
  let end: number | null = null;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node instanceof Text) {
      if (node === range.startContainer) {
        start = position + range.startOffset;
      }
      if (node === range.endContainer) {
        end = position + range.endOffset;
      }
      position += node.data.length;
    }
    node = walker.nextNode();
  }
  return start !== null && end !== null ? { start, end } : null;
};

const rangeForOffsets = (offsets: TextOffsets, doc: Document): Range | null => {
  const range = doc.createRange();
  let position = 0;
  let foundStart = false;
  let foundEnd = false;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node instanceof Text) {
      const nextPosition = position + node.data.length;
      if (!foundStart && offsets.start >= position && offsets.start <= nextPosition) {
        range.setStart(node, offsets.start - position);
        foundStart = true;
      }
      if (!foundEnd && offsets.end >= position && offsets.end <= nextPosition) {
        range.setEnd(node, offsets.end - position);
        foundEnd = true;
        break;
      }
      position = nextPosition;
    }
    node = walker.nextNode();
  }
  return foundStart && foundEnd ? range : null;
};
