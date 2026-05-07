import type { AnnotationId } from '@shared/ids.js';

export const annotationId = (value: string): AnnotationId => value as AnnotationId;

export const rangeInText = (text: Text, start: number, end: number): Range => {
  const range = text.ownerDocument.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);
  return range;
};

export const textNode = (selector: string, doc: Document = document): Text => {
  const node = doc.querySelector(selector)?.firstChild;
  if (!(node instanceof Text)) {
    throw new Error(`No text node for ${selector}`);
  }
  return node;
};

export const textNodeContaining = (value: string, doc: Document = document): Text => {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node instanceof Text && node.data.includes(value)) {
      return node;
    }
    node = walker.nextNode();
  }
  throw new Error(`No text node containing ${value}`);
};

export const rangeAcross = (
  start: Text,
  startOffset: number,
  end: Text,
  endOffset: number,
): Range => {
  const range = start.ownerDocument.createRange();
  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  return range;
};
