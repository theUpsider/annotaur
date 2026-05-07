import type { AnnotationColor } from '@shared/index.js';

import type { BrowserApi } from './browser-api.js';

export const SYNC_ALARM_NAME = 'annotaur.sync.tick';
export const DEFAULT_SYNC_INTERVAL_MINUTES = 5;
export const DEFAULT_ANNOTATION_COLOR: AnnotationColor = 'yellow';

export interface MetaDefaultsRepository {
  getSyncIntervalMinutes(): Promise<number | null>;
  setSyncIntervalMinutes(minutes: number): Promise<void>;
  getDefaultColor(): Promise<AnnotationColor | null>;
  setDefaultColor(color: AnnotationColor): Promise<void>;
}

export const seedDefaults = async (metaRepo: MetaDefaultsRepository): Promise<void> => {
  const [syncIntervalMinutes, defaultColor] = await Promise.all([
    metaRepo.getSyncIntervalMinutes(),
    metaRepo.getDefaultColor(),
  ]);

  if (syncIntervalMinutes === null) {
    await metaRepo.setSyncIntervalMinutes(DEFAULT_SYNC_INTERVAL_MINUTES);
  }
  if (defaultColor === null) {
    await metaRepo.setDefaultColor(DEFAULT_ANNOTATION_COLOR);
  }
};

export const registerAlarms = async (
  api: Pick<BrowserApi, 'alarms'>,
  metaRepo: Pick<MetaDefaultsRepository, 'getSyncIntervalMinutes'>,
): Promise<void> => {
  const interval = (await metaRepo.getSyncIntervalMinutes()) ?? DEFAULT_SYNC_INTERVAL_MINUTES;
  await api.alarms.clear(SYNC_ALARM_NAME);
  await api.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: interval });
};

export const installLifecycleHooks = (
  api: Pick<BrowserApi, 'runtime' | 'alarms'>,
  deps: { readonly metaRepo: MetaDefaultsRepository },
): void => {
  api.runtime.onInstalled.addListener(async () => {
    await seedDefaults(deps.metaRepo);
    await registerAlarms(api, deps.metaRepo);
  });

  api.runtime.onStartup.addListener(async () => {
    await registerAlarms(api, deps.metaRepo);
  });
};
