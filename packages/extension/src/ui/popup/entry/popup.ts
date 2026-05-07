/* v8 ignore file */
// @requirement FR-018 NFR-003

import browser from 'webextension-polyfill';
import type { BackgroundRequest, BackgroundResponse } from '@shared/index.js';
import type { ThemeMode } from '@/ui/shell/index.js';
import { registerAllComponents } from '@/ui/shell/index.js';
import { sendBackgroundRequest, subscribeBackgroundEvents } from '@/messaging/client.js';
import {
  PopupStore,
  type PopupBrowserApi,
  type PopupMessagingClient,
} from '../data/popup-store.js';
import { mountPopup } from '../controller/popup-controller.js';

registerAllComponents();

const client: PopupMessagingClient = {
  send: (request): Promise<BackgroundResponse> =>
    sendBackgroundRequest(request as BackgroundRequest),
  subscribe: subscribeBackgroundEvents,
};
const api: PopupBrowserApi = browser;
const root = document.getElementById('root') ?? document.body;

const loadTheme = async (): Promise<ThemeMode | null> => {
  const value = await browser.storage.local.get('annotaur:theme');
  const theme = value['annotaur:theme'];
  return theme === 'light' || theme === 'dark' || theme === 'system' ? theme : null;
};

mountPopup(root, new PopupStore(client, api), loadTheme).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Popup failed to load';
  root.innerHTML = `<ann-empty-state variant="error" heading="Popup unavailable" description="${message}"></ann-empty-state>`;
});
