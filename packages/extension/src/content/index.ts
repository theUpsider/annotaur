// @requirement FR-123
// Entry path is fixed by packages/extension/vite.content.config.ts: src/content/index.ts.
import { startAnnotaurContent } from './entry.js';

void startAnnotaurContent().catch((error: unknown) => {
  console.error('[Annotaur] content script failed to initialize', error);
});
