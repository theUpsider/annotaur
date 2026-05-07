import { describe, expect, it } from 'vitest';

import { describeRange } from './describe.js';
import { resolveAnchor } from './resolve.js';
import { rangeForOffsets, textForRange } from './text-projection.js';

const load = (html: string): Document => {
  document.body.innerHTML = html;
  return document;
};

const rangeForText = (doc: Document, start: number, end: number): Range => {
  const range = rangeForOffsets(doc, start, end);
  expect(range).not.toBeNull();
  return range as Range;
};

describe('anchoring integration', () => {
  it('round-trips identical DOM and resolves through text-quote first', () => {
    const doc = load('<main><article><p>Hello <em>world</em> foo</p></article></main>');
    const bundle = describeRange(rangeForText(doc, 6, 11), doc);

    const resolved = resolveAnchor(bundle, doc);
    expect(resolved?.strategy).toBe('text-quote');
    expect(resolved?.confidence).toBe('exact');
    expect(resolved ? textForRange(doc, resolved.range) : null).toBe('world');
  });

  it('survives sibling insertion that breaks range and position anchors', () => {
    const doc = load('<main><article><p>Target quote</p></article></main>');
    const bundle = describeRange(rangeForText(doc, 0, 12), doc);
    const mutated = load('<main><article><p>Inserted text</p><p>Target quote</p></article></main>');

    const resolved = resolveAnchor(bundle, mutated);
    expect(resolved?.strategy).toBe('text-quote');
    expect(resolved?.confidence).toBe('exact');
    expect(resolved ? textForRange(mutated, resolved.range) : null).toBe('Target quote');
  });

  it('recovers a target with a small typo using fuzzy TextQuote confidence', () => {
    const doc = load('<main><p>Start Hello world End</p></main>');
    const bundle = describeRange(rangeForText(doc, 6, 17), doc);
    const edited = load('<main><p>Start Hello wrld End</p></main>');

    const resolved = resolveAnchor(bundle, edited);
    expect(resolved?.strategy).toBe('text-quote');
    expect(resolved?.confidence).toBe('fuzzy');
    expect(resolved ? textForRange(edited, resolved.range) : null).toBe('Hello wrld');
  });

  it('returns null when the target has been removed entirely', () => {
    const doc = load('<main><p>Start Hello world End</p></main>');
    const bundle = describeRange(rangeForText(doc, 6, 17), doc);
    const removed = load('<main><p>Start End</p></main>');

    expect(resolveAnchor(bundle, removed)).toBeNull();
  });

  it('uses prefix and suffix context to resolve duplicate quotes at the correct location', () => {
    const doc = load('<main><p>Alpha target omega.</p><p>Beta target gamma.</p></main>');
    const start = 'Alpha target omega. Beta '.length;
    const bundle = describeRange(rangeForText(doc, start, start + 'target'.length), doc);

    const resolved = resolveAnchor(bundle, doc);
    expect(resolved?.strategy).toBe('text-quote');
    expect(resolved ? textForRange(doc, resolved.range) : null).toBe('target');
    expect(resolved?.range.startContainer.textContent).toBe('Beta target gamma.');
  });

  it('round-trips a selection across two paragraphs', () => {
    const doc = load('<main><p>First paragraph</p><p>Second paragraph</p></main>');
    const bundle = describeRange(rangeForText(doc, 6, 22), doc);

    const resolved = resolveAnchor(bundle, doc);
    expect(resolved?.strategy).toBe('text-quote');
    expect(resolved ? textForRange(doc, resolved.range) : null).toBe('paragraph Second');
  });
});
