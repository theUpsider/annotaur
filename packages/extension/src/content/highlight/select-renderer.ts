import type { HighlightRendererDebug } from './highlight-types.js';
import { createCssHighlightRenderer, supportsCssHighlights } from './css-highlight-renderer.js';
import { createWrapHighlightRenderer } from './wrap-highlight-renderer.js';

export const createHighlightRenderer = (doc: Document = document): HighlightRendererDebug => {
  if (supportsCssHighlights(doc)) {
    return createCssHighlightRenderer(doc);
  }
  return createWrapHighlightRenderer(doc);
};
