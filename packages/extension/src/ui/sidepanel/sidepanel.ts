/* v8 ignore file */
// @requirement FR-010 FR-015 FR-016 A11Y-001

import type { BackgroundEvent, BackgroundRequest, BackgroundResponse } from '@shared/index.js';
import { sendBackgroundRequest, subscribeBackgroundEvents } from '@/messaging/client.js';
import { registerAllComponents } from '@/ui/shell/index.js';

import {
  AnnotationsStore,
  type BackgroundRequestInput,
  type MessagingClientLike,
} from './data/annotations-store.js';
import { ConflictsStore } from './stores/conflicts-store.js';
import { mountSidePanel } from './controller/sidepanel-controller.js';

const client: MessagingClientLike = {
  send: (request: BackgroundRequestInput): Promise<BackgroundResponse> =>
    sendBackgroundRequest(request as BackgroundRequest),
  subscribe: (listener: (event: BackgroundEvent) => void): (() => void) =>
    subscribeBackgroundEvents(listener),
};

const renderFailure = (error: unknown): void => {
  console.error('[Annotaur] side panel failed', error);
  document.body.innerHTML = `<main style="font-family:system-ui;padding:24px"><h1>Annotaur could not load</h1><p>Refresh the extension or reopen the side panel.</p></main>`;
};

try {
  registerAllComponents();
  const store = new AnnotationsStore(client);
  const conflictsStore = new ConflictsStore(client);
  mountSidePanel(document.body, store, conflictsStore);
  window.addEventListener('unhandledrejection', (event) => renderFailure(event.reason));
} catch (error) {
  renderFailure(error);
}
