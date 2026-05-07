// @requirement FR-023 FR-034 FR-043 FR-049 FR-059 FR-063 FR-065 FR-066 FR-132 FR-133 NFR-001

import browser from 'webextension-polyfill';
import type Browser from 'webextension-polyfill';

import type { BackgroundEvent, BackgroundRequest, ResponseFor } from '@shared/messages.js';

import {
  isWireRequest,
  serializeError,
  type SerializedError,
  type WireEvent,
  type WireResponse,
} from './protocol.js';

export type HandlerContext = {
  readonly sender: Browser.Runtime.MessageSender;
};

export type HandlerMap = {
  readonly [RequestType in BackgroundRequest['type']]: (
    req: Extract<BackgroundRequest, { readonly type: RequestType }>,
    ctx: HandlerContext,
  ) => Promise<ResponseFor<RequestType>>;
};

export const registerBackgroundHandlers = (handlers: HandlerMap): (() => void) => {
  // HandlerMap is keyed by BackgroundRequest['type']; omitting any current or future request type makes object literals fail TS exhaustiveness checks.
  const listener = async (
    message: unknown,
    sender: Browser.Runtime.MessageSender,
  ): Promise<WireResponse | undefined> => {
    if (!isWireRequest(message)) {
      return undefined;
    }

    const wireRequest = message;
    const handler = handlers[wireRequest.payload.type] as
      | ((req: typeof wireRequest.payload, ctx: HandlerContext) => Promise<unknown>)
      | undefined;
    if (handler === undefined) {
      return errorResponse(wireRequest.requestId, {
        name: 'MessagingError',
        message: `Unknown request type: ${wireRequest.payload.type}`,
        code: 'messaging/unknown-type',
      });
    }

    try {
      const response = await handler(wireRequest.payload, { sender });
      return {
        kind: 'annotaur:response',
        requestId: wireRequest.requestId,
        ok: true,
        payload: response,
      };
    } catch (error) {
      return errorResponse(wireRequest.requestId, serializeError(error));
    }
  };

  browser.runtime.onMessage.addListener(listener);
  return () => browser.runtime.onMessage.removeListener(listener);
};

export const broadcastBackgroundEvent = async (event: BackgroundEvent): Promise<void> => {
  const wireEvent: WireEvent = {
    kind: 'annotaur:event',
    payload: event,
  };

  await browser.runtime.sendMessage(wireEvent);
  const tabs = await browser.tabs.query({});
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined) {
        return;
      }

      try {
        await browser.tabs.sendMessage(tab.id, wireEvent);
      } catch {
        // A tab may not have an Annotaur content-script listener; continue broadcasting to other tabs.
      }
    }),
  );
};

const errorResponse = (requestId: string, error: SerializedError): WireResponse => ({
  kind: 'annotaur:response',
  requestId,
  ok: false,
  error,
});
