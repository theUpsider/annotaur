// @requirement FR-057 FR-058 FR-059 FR-060 FR-062

import type { BackgroundEvent } from '@shared/index.js';

import type { ExecuteResult } from './executor.js';

export type SyncStatusState = 'idle' | 'running' | 'success' | 'error' | 'backoff';

export type SyncSchedulerSettings = {
  readonly webdav: { readonly url: string; readonly syncOnChange: boolean };
  readonly sync: { readonly intervalMinutes: number };
};

export type SyncSchedulerDeps = {
  readonly alarms: {
    readonly clear: (name?: string) => Promise<boolean>;
    readonly create: (
      name: string,
      alarmInfo: { readonly periodInMinutes?: number; readonly delayInMinutes?: number },
    ) => void | Promise<void>;
    readonly onAlarm: {
      readonly addListener: (
        listener: (alarm: { readonly name: string }) => void | Promise<void>,
      ) => void;
      readonly removeListener?: (
        listener: (alarm: { readonly name: string }) => void | Promise<void>,
      ) => void;
    };
  };
  readonly settings: { readonly get: () => Promise<SyncSchedulerSettings> };
  readonly runOnce: (reason: string) => Promise<ExecuteResult>;
  readonly eventBus: { readonly emit: (event: BackgroundEvent) => void | Promise<void> };
  readonly setTimeout?: (handler: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout?: (handle: ReturnType<typeof setTimeout>) => void;
};

export const SYNC_ENGINE_ALARM_NAME = 'annotaur:sync';

const DEBOUNCE_MS = 800;
const BACKOFF_MINUTES = [1, 5, 15, 60] as const;

export class SyncScheduler {
  #settings: SyncSchedulerSettings | undefined;
  #running = false;
  #rerunAfter = false;
  #rerunScheduled = false;
  #failureCount = 0;
  #paused = false;
  #status: SyncStatusState = 'idle';
  #debounceHandle: ReturnType<typeof setTimeout> | undefined;
  readonly #alarmListener = (alarm: { readonly name: string }): void => {
    if (alarm.name === SYNC_ENGINE_ALARM_NAME) void this.triggerNow('alarm');
  };

  constructor(private readonly deps: SyncSchedulerDeps) {}

  async start(): Promise<void> {
    this.#settings = await this.deps.settings.get();
    this.deps.alarms.onAlarm.addListener(this.#alarmListener);
    if (this.#settings.webdav.url.trim().length === 0) {
      return;
    }
    await this.deps.alarms.clear(SYNC_ENGINE_ALARM_NAME);
    await this.deps.alarms.create(SYNC_ENGINE_ALARM_NAME, {
      periodInMinutes: this.#settings.sync.intervalMinutes,
    });
  }

  stop(): void {
    this.deps.alarms.onAlarm.removeListener?.(this.#alarmListener);
    if (this.#debounceHandle !== undefined) {
      (this.deps.clearTimeout ?? clearTimeout)(this.#debounceHandle);
      this.#debounceHandle = undefined;
    }
  }

  async triggerNow(reason: string): Promise<ExecuteResult | undefined> {
    if (this.#paused) {
      return undefined;
    }
    if (this.#running) {
      this.#rerunAfter = true;
      return undefined;
    }
    this.#running = true;
    await this.emit('running');
    try {
      const result = await this.deps.runOnce(reason);
      if (result.errors.length > 0) {
        await this.handleFailure(result);
      } else {
        this.#failureCount = 0;
        await this.emit('success');
        await this.emit('idle');
      }
      return result;
    } finally {
      this.#running = false;
      if (this.#rerunAfter && !this.#paused) {
        this.#rerunAfter = false;
        this.#rerunScheduled = true;
        void this.triggerNow('rerun-after').finally(() => {
          this.#rerunScheduled = false;
        });
      }
    }
  }

  async onLocalChange(_id: string): Promise<void> {
    this.#settings ??= await this.deps.settings.get();
    if (!this.#settings.webdav.syncOnChange) {
      return;
    }
    if (this.#debounceHandle !== undefined) {
      (this.deps.clearTimeout ?? clearTimeout)(this.#debounceHandle);
    }
    // Decision: local-change sync waits 800 ms so bursty annotation edits coalesce into one WebDAV run.
    this.#debounceHandle = (this.deps.setTimeout ?? setTimeout)(() => {
      this.#debounceHandle = undefined;
      void this.triggerNow('local-change');
    }, DEBOUNCE_MS);
  }

  getStatus(): SyncStatusState {
    return this.#status;
  }

  hasPendingRerunForTests(): boolean {
    return this.#rerunScheduled;
  }

  private async handleFailure(result: ExecuteResult): Promise<void> {
    const auth = result.errors.find((error) => error.code === 'auth' || error.code === 'forbidden');
    if (auth !== undefined) {
      this.#paused = true;
      await this.emit('error', auth.message);
      return;
    }
    this.#failureCount += 1;
    const delay =
      BACKOFF_MINUTES[Math.min(this.#failureCount - 1, BACKOFF_MINUTES.length - 1)] ?? 60;
    // Decision: persistent failures back off through 1/5/15/60 minute one-shot alarms, resetting after a clean run.
    await this.deps.alarms.create(SYNC_ENGINE_ALARM_NAME, { delayInMinutes: delay });
    await this.emit('backoff', `Retrying sync in ${delay} minute${delay === 1 ? '' : 's'}`);
  }

  private async emit(state: SyncStatusState, error?: string): Promise<void> {
    this.#status = state;
    const eventState: 'idle' | 'syncing' | 'error' =
      state === 'running' ? 'syncing' : state === 'error' ? 'error' : 'idle';
    await this.deps.eventBus.emit({
      type: 'sync.statusChanged',
      state: eventState,
      ...(error === undefined ? {} : { error }),
      sequence: Date.now(),
    });
  }
}
