/**
 * Host-document selector generation only; iframe contents are out of scope for v1.
 */

import { cssSelector, type CssSelector } from '@shared/anchor.js';

const isDocument = (root: Document | Element): root is Document =>
  root.nodeType === Node.DOCUMENT_NODE;

const ownerDocumentFor = (root: Document | Element): Document =>
  isDocument(root) ? root : root.ownerDocument;

const scopeElementFor = (root: Document | Element): Element =>
  isDocument(root) ? (root.body ?? root.documentElement) : root;

const escapeIdent = (document: Document, value: string): string => {
  const escape = document.defaultView?.CSS?.escape ?? globalThis.CSS?.escape;
  if (escape) {
    return escape(value);
  }

  return value.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
};

const queryAll = (root: Document | Element, selector: string): Element[] => {
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
};

export const resolvesUniquelyTo = (
  selector: string,
  element: Element,
  root: Document | Element = element.ownerDocument,
): boolean => {
  const matches = queryAll(root, selector);
  return matches.length === 1 && matches[0] === element;
};

export const resolveSelector = (
  selector: CssSelector | string,
  root: Document | Element = document,
): Element | null => {
  try {
    return root.querySelector(selector);
  } catch {
    return null;
  }
};

const nthOfType = (element: Element): number => {
  let index = 1;
  let sibling = element.previousElementSibling;
  while (sibling) {
    if (sibling.tagName === element.tagName) {
      index += 1;
    }
    sibling = sibling.previousElementSibling;
  }

  return index;
};

const segmentFor = (element: Element): string =>
  `${element.tagName.toLowerCase()}:nth-of-type(${nthOfType(element)})`;

export const selectorForElement = (
  element: Element,
  root: Document | Element = element.ownerDocument,
): CssSelector => {
  if (!scopeElementFor(root).contains(element) && scopeElementFor(root) !== element) {
    throw new Error('Cannot create selector for an element outside the root.');
  }

  const doc = ownerDocumentFor(root);
  if (element.id.length > 0) {
    const idSelector = `#${escapeIdent(doc, element.id)}`;
    if (resolvesUniquelyTo(idSelector, element, root)) {
      return cssSelector(idSelector);
    }
  }

  const segments: string[] = [];
  let current: Element | null = element;
  const boundary = isDocument(root) ? doc.body : root;

  while (current && current !== boundary && current !== doc.documentElement) {
    segments.unshift(segmentFor(current));
    const selector = segments.join(' > ');
    if (resolvesUniquelyTo(selector, element, root)) {
      return cssSelector(selector);
    }
    current = current.parentElement;
  }

  if (current) {
    segments.unshift(current.tagName.toLowerCase());
  }

  return cssSelector(segments.join(' > '));
};
