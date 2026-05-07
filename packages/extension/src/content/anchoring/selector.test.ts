import { describe, expect, it } from 'vitest';

import { resolveSelector, resolvesUniquelyTo, selectorForElement } from './selector.js';

const load = (html: string): Document => {
  document.body.innerHTML = html;
  return document;
};

const requireElement = (selector: string, root: Document | Element = document): Element => {
  const element = root.querySelector(selector);
  expect(element).not.toBeNull();
  return element as Element;
};

describe('selector generator', () => {
  it('prefers unique ids', () => {
    const doc = load('<main><article id="target"><p>Hello</p></article></main>');
    const article = requireElement('article', doc);

    expect(selectorForElement(article, doc)).toBe('#target');
    expect(resolveSelector('#target', doc)).toBe(article);
  });

  it('escapes special characters in id selectors', () => {
    const doc = load('<main><p id="a:b.c value">Hello</p></main>');
    const paragraph = requireElement('p', doc);
    const selector = selectorForElement(paragraph, doc);

    expect(selector).toContain('#a\\:b\\.c\\ value');
    expect(resolveSelector(selector, doc)).toBe(paragraph);
  });

  it('falls back to nth-of-type paths when ids are missing', () => {
    const doc = load('<main><article><p>One</p><p><em>Two</em></p><p>Three</p></article></main>');
    const paragraph = requireElement('article > p:nth-of-type(2)', doc);

    expect(selectorForElement(paragraph, doc)).toBe('p:nth-of-type(2)');
    expect(resolveSelector(selectorForElement(paragraph, doc), doc)).toBe(paragraph);
  });

  it('walks up to disambiguate repeated nested structures', () => {
    const doc = load(`
      <main>
        <article><section><p>One</p></section></article>
        <article><section><p>Two</p></section></article>
      </main>
    `);
    const paragraph = requireElement('article:nth-of-type(2) p', doc);

    expect(selectorForElement(paragraph, doc)).toBe(
      'article:nth-of-type(2) > section:nth-of-type(1) > p:nth-of-type(1)',
    );
  });

  it('validates uniqueness relative to a custom element root', () => {
    const doc = load('<main><section><p>One</p></section><section><p>Two</p></section></main>');
    const secondSection = requireElement('section:nth-of-type(2)', doc);
    const paragraph = requireElement('p', secondSection);

    expect(selectorForElement(paragraph, secondSection)).toBe('p:nth-of-type(1)');
    expect(resolvesUniquelyTo('p:nth-of-type(1)', paragraph, doc)).toBe(false);
    expect(resolvesUniquelyTo('p:nth-of-type(1)', paragraph, secondSection)).toBe(true);
  });

  it('throws for elements outside the supplied root and ignores invalid selectors', () => {
    const doc = load('<main><p>One</p></main><aside><p>Two</p></aside>');
    const main = requireElement('main', doc);
    const asideParagraph = requireElement('aside p', doc);

    expect(() => selectorForElement(asideParagraph, main)).toThrow(/outside the root/);
    expect(resolveSelector('?', doc)).toBeNull();
  });
});
