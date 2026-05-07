/**
 * Pure DOM text projection for host documents only; iframe contents are out of scope for v1.
 */

export type TextPoint = {
  readonly node: Text;
  readonly offset: number;
};

export type TextProjection = {
  readonly text: string;
  readonly points: readonly TextPoint[];
};

const SKIPPED_ELEMENTS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);
const BLOCK_ELEMENTS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BODY',
  'BR',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TD',
  'TH',
  'TR',
  'UL',
]);

const isDocument = (root: Document | Element): root is Document =>
  root.nodeType === Node.DOCUMENT_NODE;

const ownerDocumentFor = (root: Document | Element): Document =>
  isDocument(root) ? root : root.ownerDocument;

const rootNodeFor = (root: Document | Element): Node => {
  if (isDocument(root)) {
    return root.body ?? root.documentElement ?? root;
  }

  return root;
};

const isWhitespace = (value: string): boolean => /\s/.test(value);

const containsPoint = (root: Document | Element, node: Node): boolean => {
  if (isDocument(root)) {
    return root === node.ownerDocument || root.contains(node);
  }

  return root === node || root.contains(node);
};

const textNodeFor = (root: Document | Element, node: Node): Text | null => {
  const textConstructor = ownerDocumentFor(root).defaultView?.Text;
  return textConstructor && node instanceof textConstructor ? node : null;
};

export const normalizeText = (value: string): string => value.replace(/\s+/g, ' ').trim();

export const projectText = (root: Document | Element): TextProjection => {
  const text: string[] = [];
  const points: TextPoint[] = [];

  const appendSpace = (point: TextPoint | null): void => {
    if (text.length === 0 || text[text.length - 1] === ' ') {
      return;
    }

    text.push(' ');
    if (point) {
      points.push(point);
    } else {
      const lastPoint = points[points.length - 1];
      if (lastPoint) {
        points.push(lastPoint);
      }
    }
  };

  const appendChar = (char: string, point: TextPoint): void => {
    if (isWhitespace(char)) {
      appendSpace(point);
      return;
    }

    text.push(char);
    points.push(point);
  };

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = textNodeFor(root, node);
      if (!textNode) {
        return;
      }

      for (let offset = 0; offset < textNode.data.length; offset += 1) {
        appendChar(textNode.data[offset] ?? '', { node: textNode, offset });
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_NODE) {
      return;
    }

    const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : null;
    if (element && SKIPPED_ELEMENTS.has(element.tagName)) {
      return;
    }

    const isBlock = element ? BLOCK_ELEMENTS.has(element.tagName) : false;
    if (isBlock) {
      appendSpace(null);
    }

    node.childNodes.forEach(walk);

    if (element?.tagName === 'BR' || isBlock) {
      appendSpace(null);
    }
  };

  walk(rootNodeFor(root));

  while (text[0] === ' ') {
    text.shift();
    points.shift();
  }

  while (text[text.length - 1] === ' ') {
    text.pop();
    points.pop();
  }

  return { text: text.join(''), points };
};

export const pointAtOffset = (projection: TextProjection, offset: number): TextPoint | null => {
  if (offset < 0 || offset > projection.text.length) {
    return null;
  }

  if (projection.points.length === 0) {
    return null;
  }

  if (offset === projection.text.length) {
    const point = projection.points[projection.points.length - 1];
    return point
      ? { node: point.node, offset: Math.min(point.offset + 1, point.node.data.length) }
      : null;
  }

  return projection.points[offset] ?? null;
};

export const rangeForOffsets = (
  root: Document | Element,
  start: number,
  end: number,
): Range | null => {
  if (end < start) {
    return null;
  }

  const projection = projectText(root);
  const startPoint = pointAtOffset(projection, start);
  const endPoint = pointAtOffset(projection, end);
  if (!startPoint || !endPoint) {
    return null;
  }

  const range = ownerDocumentFor(root).createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  return range;
};

export const offsetsForRange = (
  root: Document | Element,
  range: Range,
): [number, number] | null => {
  if (
    range.collapsed ||
    !containsPoint(root, range.startContainer) ||
    !containsPoint(root, range.endContainer)
  ) {
    return null;
  }

  const projection = projectText(root);
  let start: number | null = null;
  let end: number | null = null;

  for (let index = 0; index < projection.points.length; index += 1) {
    const point = projection.points[index];
    if (!point) {
      continue;
    }

    const afterOrAtStart = range.comparePoint(point.node, point.offset) >= 0;
    const beforeEnd =
      range.comparePoint(point.node, Math.min(point.offset + 1, point.node.data.length)) <= 0;

    if (afterOrAtStart && beforeEnd) {
      start ??= index;
      end = index + 1;
    }
  }

  return start === null || end === null ? null : [start, end];
};

export const textForRange = (root: Document | Element, range: Range): string | null => {
  const offsets = offsetsForRange(root, range);
  if (!offsets) {
    return null;
  }

  const [start, end] = offsets;
  return projectText(root).text.slice(start, end);
};
