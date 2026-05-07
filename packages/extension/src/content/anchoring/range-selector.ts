/**
 * CSS Range anchors for host documents only; iframe contents are out of scope for v1.
 */

import type { Anchor } from '@shared/anchor.js';

import { resolveSelector, selectorForElement } from './selector.js';
import { InvalidRangeError } from './text-quote.js';
import { textForRange } from './text-projection.js';

export type RangeAnchor = Extract<Anchor, { kind: 'range' }>;

const isDocument = (root: Document | Element): root is Document =>
  root.nodeType === Node.DOCUMENT_NODE;

const ownerDocumentFor = (root: Document | Element): Document =>
  isDocument(root) ? root : root.ownerDocument;

const elementForContainer = (node: Node): Element | null => {
  if (node.nodeType === Node.ELEMENT_NODE) {
    return node as Element;
  }

  return node.parentElement;
};

const offsetWithinElement = (container: Node, offset: number, element: Element): number => {
  if (container.nodeType === Node.TEXT_NODE) {
    let total = offset;
    const walker = ownerDocumentFor(element).createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      if (current === container) {
        return total;
      }
      total += current.textContent?.length ?? 0;
      current = walker.nextNode();
    }
  }

  return offset;
};

const pointFromElementOffset = (
  element: Element,
  offset: number,
): { readonly node: Node; readonly offset: number } | null => {
  let remaining = offset;
  const walker = ownerDocumentFor(element).createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();

  while (current) {
    const length = current.textContent?.length ?? 0;
    if (remaining <= length) {
      return { node: current, offset: remaining };
    }
    remaining -= length;
    current = walker.nextNode();
  }

  return offset === 0 ? { node: element, offset: 0 } : null;
};

export const describe = (range: Range, root: Document | Element = document): RangeAnchor => {
  if (range.collapsed) {
    throw new InvalidRangeError();
  }

  const startElement = elementForContainer(range.startContainer);
  const endElement = elementForContainer(range.endContainer);
  if (!startElement || !endElement) {
    throw new InvalidRangeError('Range endpoints must be inside elements.');
  }

  return {
    kind: 'range',
    startSelector: selectorForElement(startElement, root),
    startOffset: offsetWithinElement(range.startContainer, range.startOffset, startElement),
    endSelector: selectorForElement(endElement, root),
    endOffset: offsetWithinElement(range.endContainer, range.endOffset, endElement),
  };
};

export const resolve = (
  anchor: RangeAnchor,
  root: Document | Element = document,
  expectedText?: string,
): Range | null => {
  const startElement = resolveSelector(anchor.startSelector, root);
  const endElement = resolveSelector(anchor.endSelector, root);
  if (!startElement || !endElement) {
    return null;
  }

  const start = pointFromElementOffset(startElement, anchor.startOffset);
  const end = pointFromElementOffset(endElement, anchor.endOffset);
  if (!start || !end) {
    return null;
  }

  const range = ownerDocumentFor(root).createRange();
  try {
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
  } catch {
    return null;
  }

  if (
    range.collapsed ||
    (expectedText !== undefined && textForRange(root, range) !== expectedText)
  ) {
    return null;
  }

  return range;
};
