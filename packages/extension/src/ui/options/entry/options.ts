/* v8 ignore file */
// @requirement FR-030

import browser from 'webextension-polyfill';
import type { BackgroundRequest, BackgroundResponse } from '@shared/index.js';
import { registerAllComponents } from '@/ui/shell/index.js';
import { sendBackgroundRequest } from '@/messaging/client.js';
import {
  SettingsStore,
  type SettingsBrowserApi,
  type SettingsMessagingClient,
} from '../data/settings-store.js';
import { mountOptions } from '../controller/options-controller.js';

registerAllComponents();

const client: SettingsMessagingClient = {
  send: (request): Promise<BackgroundResponse> =>
    sendBackgroundRequest(request as BackgroundRequest),
};
const root = document.getElementById('root') ?? document.body;
window.addEventListener('unhandledrejection', (event) => {
  console.error('[Annotaur] options unhandled rejection', event.reason);
});
mountOptions(root, new SettingsStore(client, browser as SettingsBrowserApi), client).catch(
  (error: unknown) => {
    const message = error instanceof Error ? error.message : 'Options failed to load';
    root.innerHTML = `<ann-empty-state variant="error" heading="Options unavailable" description="${message}"></ann-empty-state>`;
  },
);
