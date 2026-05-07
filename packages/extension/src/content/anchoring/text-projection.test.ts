import { describe, expect, it } from 'vitest';

import {
  offsetsForRange,
  pointAtOffset,
  projectText,
  rangeForOffsets,
  textForRange,
} from './text-projection.js';

const parse = (html: string): Document => {
  document.body.innerHTML = html;
  return document;
};

const textNode = (element: Element, index = 0): Text => {
  const node = element.childNodes[index];
  expect(node).toBeInstanceOf(Text);
  return node as Text;
};

const requireElement = (selector: string, root: Document | Element = document): Element => {
  const element = root.querySelector(selector);
  expect(element).not.toBeNull();
  return element as Element;
};

describe('text projection', () => {
  it('normalizes whitespace and excludes script-like content', () => {
    const doc = parse(`
      <main>
        <p>Hello\n   world</p>
        <script>hidden()</script>
        <style>.hidden { color: red }</style>
        <noscript>hidden</noscript>
        <p>Second<br>line</p>
      </main>
    `);

    expect(projectText(doc).text).toBe('Hello world Second line');
  });

  it('round-trips offsets for a selection spanning multiple text nodes in one element', () => {
    const doc = parse('<main><p>Hello <em>world</em> foo</p></main>');
    const paragraph = requireElement('p', doc);
    expect(requireElement('em', doc)).not.toBeNull();

    const range = doc.createRange();
    range.setStart(textNode(paragraph, 0), 2);
    range.setEnd(textNode(paragraph, 2), 3);

    expect(textForRange(doc, range)).toBe('llo world fo');
    expect(offsetsForRange(doc, range)).toEqual([2, 14]);

    const roundTrip = rangeForOffsets(doc, 2, 14);
    expect(roundTrip).not.toBeNull();
    expect(roundTrip ? textForRange(doc, roundTrip) : null).toBe('llo world fo');
  });

  it('round-trips selections across element boundaries', () => {
    const doc = parse('<main><p>First paragraph</p><p>Second paragraph</p></main>');
    const paragraphs = doc.querySelectorAll('p');
    const first = paragraphs.item(0);
    const second = paragraphs.item(1);

    const range = doc.createRange();
    range.setStart(textNode(first), 6);
    range.setEnd(textNode(second), 6);

    expect(textForRange(doc, range)).toBe('paragraph Second');
    expect(offsetsForRange(doc, range)).toEqual([6, 22]);
  });

  it('handles offset bounds at the start and end of a single text node', () => {
    const doc = parse('<main><p>Hello world</p></main>');
    const range = rangeForOffsets(doc, 0, projectText(doc).text.length);

    expect(range).not.toBeNull();
    expect(range?.startOffset).toBe(0);
    expect(range?.endOffset).toBe('Hello world'.length);
    expect(range ? textForRange(doc, range) : null).toBe('Hello world');
  });

  it('returns null for empty documents and invalid ranges', () => {
    const doc = parse('<main><script>hidden()</script></main>');
    expect(projectText(doc).text).toBe('');
    expect(rangeForOffsets(doc, 0, 0)).toBeNull();

    const nonEmpty = parse('<main><p>Hello</p></main>');
    expect(rangeForOffsets(nonEmpty, 4, 1)).toBeNull();
    expect(rangeForOffsets(nonEmpty, 0, 99)).toBeNull();
  });

  it('handles element roots, detached ranges, point bounds, and non-text nodes', () => {
    const doc = parse('<main><p>Hello <span>world</span></p><button></button></main>');
    const main = requireElement('main', doc);
    const paragraph = requireElement('p', doc);
    const button = requireElement('button', doc);
    const projection = projectText(main);
    const detached = doc.createRange();
    detached.selectNode(button);

    expect(projection.text).toBe('Hello world');
    expect(pointAtOffset(projection, -1)).toBeNull();
    expect(pointAtOffset(projection, 99)).toBeNull();
    expect(offsetsForRange(paragraph, detached)).toBeNull();
    expect(textForRange(paragraph, detached)).toBeNull();
  });
});
