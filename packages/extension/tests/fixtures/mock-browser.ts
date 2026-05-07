import { vi, type Mock } from 'vitest';
import type Browser from 'webextension-polyfill';

type RuntimeMessageListener = (
  message: unknown,
  sender: Browser.Runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => unknown;

type InstalledListener = () => unknown;
type StartupListener = () => unknown;
type CommandListener = (command: string) => unknown;
type ContextMenuClickListener = (info: Browser.Menus.OnClickData, tab?: MockTab) => unknown;
type AlarmListener = (alarm: Browser.Alarms.Alarm) => unknown;

type ListenerEvent = {
  readonly listeners: Set<RuntimeMessageListener>;
  readonly addListener: Mock<(listener: RuntimeMessageListener) => void>;
  readonly removeListener: Mock<(listener: RuntimeMessageListener) => void>;
  readonly hasListener: Mock<(listener: RuntimeMessageListener) => boolean>;
};

type GenericListenerEvent<Listener extends (...args: never[]) => unknown> = {
  readonly listeners: Set<Listener>;
  readonly addListener: Mock<(listener: Listener) => void>;
  readonly removeListener: Mock<(listener: Listener) => void>;
  readonly hasListener: Mock<(listener: Listener) => boolean>;
};

export type MockTab = Pick<Browser.Tabs.Tab, 'id' | 'windowId'>;

export type MockBrowser = {
  readonly runtime: {
    readonly onMessage: ListenerEvent;
    readonly onInstalled: GenericListenerEvent<InstalledListener>;
    readonly onStartup: GenericListenerEvent<StartupListener>;
    readonly sendMessage: Mock<(message: unknown) => Promise<unknown>>;
  };
  readonly tabs: {
    readonly query: Mock<(queryInfo: Browser.Tabs.QueryQueryInfoType) => Promise<MockTab[]>>;
    readonly sendMessage: Mock<(tabId: number, message: unknown) => Promise<unknown>>;
  };
  readonly commands: { readonly onCommand: GenericListenerEvent<CommandListener> };
  readonly contextMenus: {
    readonly create: Mock<(createProperties: Browser.Menus.CreateCreatePropertiesType) => void>;
    readonly removeAll: Mock<() => Promise<void>>;
    readonly onClicked: GenericListenerEvent<ContextMenuClickListener>;
  };
  readonly alarms: {
    readonly clear: Mock<(name?: string) => Promise<boolean>>;
    readonly create: Mock<(name: string, alarmInfo: Browser.Alarms.CreateAlarmInfoType) => void>;
    readonly onAlarm: GenericListenerEvent<AlarmListener>;
  };
  readonly sidePanel: {
    readonly open: Mock<(options: { tabId?: number; windowId?: number }) => Promise<void>>;
  };
  readonly sidebarAction: { readonly toggle: Mock<() => Promise<void>> };
  setTabs(tabs: MockTab[]): void;
  dispatchRuntimeMessage(
    message: unknown,
    sender?: Browser.Runtime.MessageSender,
  ): Promise<unknown>;
  dispatchInstalled(): Promise<void>;
  dispatchStartup(): Promise<void>;
  dispatchCommand(command: string): Promise<void>;
  dispatchContextMenuClick(info: Browser.Menus.OnClickData, tab?: MockTab): Promise<void>;
  dispatchAlarm(alarm: Browser.Alarms.Alarm): Promise<void>;
};

export const createMockBrowser = (): MockBrowser => {
  const onMessage = createListenerEvent();
  const onInstalled = createGenericListenerEvent<InstalledListener>();
  const onStartup = createGenericListenerEvent<StartupListener>();
  const onCommand = createGenericListenerEvent<CommandListener>();
  const onClicked = createGenericListenerEvent<ContextMenuClickListener>();
  const onAlarm = createGenericListenerEvent<AlarmListener>();
  let tabs: MockTab[] = [];

  const dispatchRuntimeMessage = async (
    message: unknown,
    sender: Browser.Runtime.MessageSender = {},
  ): Promise<unknown> => {
    for (const listener of onMessage.listeners) {
      const response = listener(message, sender, () => undefined);
      const awaited: unknown = response instanceof Promise ? await response : response;
      if (awaited !== undefined) {
        return awaited;
      }
    }

    return undefined;
  };

  return {
    runtime: {
      onMessage,
      onInstalled,
      onStartup,
      sendMessage: vi.fn((message: unknown) => dispatchRuntimeMessage(message)),
    },
    tabs: {
      query: vi.fn(() => Promise.resolve(tabs)),
      sendMessage: vi.fn(() => Promise.resolve(undefined)),
    },
    commands: { onCommand },
    contextMenus: {
      create: vi.fn(() => undefined),
      removeAll: vi.fn(() => Promise.resolve()),
      onClicked,
    },
    alarms: {
      clear: vi.fn(() => Promise.resolve(true)),
      create: vi.fn(() => undefined),
      onAlarm,
    },
    sidePanel: { open: vi.fn(() => Promise.resolve()) },
    sidebarAction: { toggle: vi.fn(() => Promise.resolve()) },
    setTabs(nextTabs: MockTab[]): void {
      tabs = nextTabs;
    },
    dispatchRuntimeMessage,
    async dispatchInstalled(): Promise<void> {
      await dispatchGeneric(onInstalled.listeners);
    },
    async dispatchStartup(): Promise<void> {
      await dispatchGeneric(onStartup.listeners);
    },
    async dispatchCommand(command: string): Promise<void> {
      await dispatchGeneric(onCommand.listeners, command);
    },
    async dispatchContextMenuClick(info: Browser.Menus.OnClickData, tab?: MockTab): Promise<void> {
      await dispatchGeneric(onClicked.listeners, info, tab);
    },
    async dispatchAlarm(alarm: Browser.Alarms.Alarm): Promise<void> {
      await dispatchGeneric(onAlarm.listeners, alarm);
    },
  };
};

const createListenerEvent = (): ListenerEvent => {
  const listeners = new Set<RuntimeMessageListener>();

  return {
    listeners,
    addListener: vi.fn((listener: RuntimeMessageListener) => {
      listeners.add(listener);
    }),
    removeListener: vi.fn((listener: RuntimeMessageListener) => {
      listeners.delete(listener);
    }),
    hasListener: vi.fn((listener: RuntimeMessageListener) => listeners.has(listener)),
  };
};

const createGenericListenerEvent = <
  Listener extends (...args: never[]) => unknown,
>(): GenericListenerEvent<Listener> => {
  const listeners = new Set<Listener>();

  return {
    listeners,
    addListener: vi.fn((listener: Listener) => {
      listeners.add(listener);
    }),
    removeListener: vi.fn((listener: Listener) => {
      listeners.delete(listener);
    }),
    hasListener: vi.fn((listener: Listener) => listeners.has(listener)),
  };
};

const dispatchGeneric = async <Args extends readonly unknown[]>(
  listeners: ReadonlySet<(...args: Args) => unknown>,
  ...args: Args
): Promise<void> => {
  for (const listener of listeners) {
    const response = listener(...args);
    if (response instanceof Promise) {
      await response;
    }
  }
};
