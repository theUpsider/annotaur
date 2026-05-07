import { describeRange, resolveAnchor } from './anchoring/index.js';
import {
  canonicalizeContentUrl,
  ContentController,
  ExtensionMessagingClient,
  RuntimeBackgroundEventBus,
} from './controller/index.js';
import { createHighlightRenderer } from './highlight/index.js';
import { registerAnnotaurToolbar } from './toolbar/index.js';
import type { AnnotaurToolbar } from './toolbar/index.js';

export const startAnnotaurContent = async (
  doc: Document = document,
): Promise<ContentController> => {
  registerAnnotaurToolbar();
  const toolbar = doc.createElement('annotaur-toolbar') as AnnotaurToolbar;
  const controller = new ContentController({
    messaging: new ExtensionMessagingClient(),
    backgroundEvents: new RuntimeBackgroundEventBus(),
    renderer: createHighlightRenderer(doc),
    toolbar,
    document: doc,
    anchoring: { describe: describeRange, resolve: resolveAnchor },
    canonicalizeUrl: canonicalizeContentUrl,
  });
  await controller.init();
  return controller;
};
