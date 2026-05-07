// @requirement FR-023 FR-034 FR-043 FR-049 FR-059 FR-063 FR-065 FR-066 FR-132 FR-133 NFR-001

import browser from 'webextension-polyfill';

import { MessagingError } from '@shared/errors.js';
import type { BackgroundEvent, BackgroundRequest, ResponseFor } from '@shared/messages.js';

import { deserializeError, isWireEvent, isWireResponse, type WireRequest } from './protocol.js';

const DEFAULT_TIMEOUT_MS = 5_000;

export type SendBackgroundRequestOptions = {
  readonly timeoutMs?: number;
};

export const sendBackgroundRequest = async <Request extends BackgroundRequest>(
  request: Request,
  options: SendBackgroundRequestOptions = {},
): Promise<ResponseFor<Request['type']>> => {
  const requestId = crypto.randomUUID();
  const payload = { ...request, requestId } as Request;
  const wireRequest: WireRequest = {
    kind: 'annotaur:request',
    requestId,
    payload,
  };

  const response = await withTimeout(
    browser.runtime.sendMessage(wireRequest),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );

  if (!isWireResponse(response) || response.requestId !== requestId) {
    throw new MessagingError(
      'messaging/invalid-response',
      'Received an invalid background response',
    );
  }

  if (!response.ok) {
    throw deserializeError(response.error);
  }

  return response.payload as ResponseFor<Request['type']>;
};

export const subscribeBackgroundEvents = (
  handler: (event: BackgroundEvent) => void,
): (() => void) => {
  const listener = (message: unknown): undefined => {
    if (isWireEvent(message)) {
      handler(message.payload);
    }

    return undefined;
  };

  browser.runtime.onMessage.addListener(listener);
  return () => browser.runtime.onMessage.removeListener(listener);
};

const withTimeout = async <Response>(
  promise: Promise<Response>,
  timeoutMs: number,
): Promise<Response> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new MessagingError(
          'messaging/timeout',
          `Background request timed out after ${timeoutMs}ms`,
        ),
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
};
