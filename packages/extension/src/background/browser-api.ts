import browser from 'webextension-polyfill';
import type Browser from 'webextension-polyfill';

export type ListenerHandle<Listener extends (...args: readonly never[]) => unknown> = {
  readonly addListener: (listener: Listener) => void;
  readonly removeListener?: (listener: Listener) => void;
};

export type BrowserApi = {
  readonly runtime: {
    readonly onInstalled: ListenerHandle<() => void | Promise<void>>;
    readonly onStartup: ListenerHandle<() => void | Promise<void>>;
    readonly sendMessage: (message: unknown) => Promise<unknown>;
  };
  readonly tabs: {
    readonly query: (
      queryInfo: Browser.Tabs.QueryQueryInfoType,
    ) => Promise<Array<Pick<Browser.Tabs.Tab, 'id' | 'windowId'>>>;
    readonly sendMessage: (tabId: number, message: unknown) => Promise<unknown>;
  };
  readonly commands: {
    readonly onCommand: ListenerHandle<(command: string) => void | Promise<void>>;
  };
  readonly contextMenus: {
    readonly create: (
      createProperties: Browser.Menus.CreateCreatePropertiesType,
    ) => void | Promise<unknown>;
    readonly removeAll: () => void | Promise<unknown>;
    readonly onClicked: ListenerHandle<
      (
        info: Browser.Menus.OnClickData,
        tab?: Pick<Browser.Tabs.Tab, 'id' | 'windowId'>,
      ) => void | Promise<void>
    >;
  };
  readonly alarms: {
    readonly clear: (name?: string) => Promise<boolean>;
    readonly create: (
      name: string,
      alarmInfo: Browser.Alarms.CreateAlarmInfoType,
    ) => void | Promise<void>;
    readonly onAlarm: ListenerHandle<(alarm: Browser.Alarms.Alarm) => void | Promise<void>>;
  };
  readonly sidePanel?: {
    readonly open: (options: {
      readonly tabId?: number;
      readonly windowId?: number;
    }) => Promise<void> | void;
  };
  readonly sidebarAction?: {
    readonly toggle: () => Promise<void> | void;
  };
  readonly storage?: {
    readonly session?: {
      readonly set: (items: Record<string, unknown>) => Promise<void> | void;
    };
    readonly local?: {
      readonly get?: (key: string) => Promise<Record<string, unknown>>;
      readonly set?: (items: Record<string, unknown>) => Promise<void> | void;
      readonly remove: (keys: readonly string[] | string) => Promise<void> | void;
    };
    readonly sync?: {
      readonly get?: (key: string) => Promise<Record<string, unknown>>;
      readonly set?: (items: Record<string, unknown>) => Promise<void> | void;
      readonly remove: (keys: readonly string[] | string) => Promise<void> | void;
    };
  };
};

type GlobalBrowserLike = BrowserApi;

export const globalBrowserApi = (): BrowserApi => {
  const chromeGlobal = globalThis as typeof globalThis & { chrome?: unknown; browser?: unknown };
  const candidate = (chromeGlobal.browser ?? chromeGlobal.chrome ?? browser) as GlobalBrowserLike;
  return candidate;
};
