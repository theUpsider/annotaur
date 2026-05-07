import { broadcastBackgroundEvent } from '@/messaging/server.js';

import type { BrowserApi } from './browser-api.js';
import { SYNC_ALARM_NAME } from './lifecycle.js';

export const installAlarmHandlers = (api: Pick<BrowserApi, 'alarms'>): void => {
  api.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== SYNC_ALARM_NAME) {
      return;
    }
    void broadcastBackgroundEvent({ type: 'sync.tick' });
  });
};
