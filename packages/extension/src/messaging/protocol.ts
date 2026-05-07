// @requirement FR-023 FR-034 FR-043 FR-049 FR-059 FR-063 FR-065 FR-066 FR-132 FR-133 NFR-001

import type { BackgroundEvent, BackgroundRequest } from '@shared/messages.js';
import { AnnotaurError, MessagingError } from '@shared/errors.js';

export type SerializedError = {
  readonly name: string;
  readonly message: string;
  readonly code?: string;
  readonly cause?: SerializedError | string;
};

export type WireRequest = {
  readonly kind: 'annotaur:request';
  readonly requestId: string;
  readonly payload: BackgroundRequest;
};

export type WireResponse = {
  readonly kind: 'annotaur:response';
  readonly requestId: string;
} & (
  | { readonly ok: true; readonly payload: unknown }
  | { readonly ok: false; readonly error: SerializedError }
);

export type WireEvent = {
  readonly kind: 'annotaur:event';
  readonly payload: BackgroundEvent;
};

export const serializeError = (error: unknown): SerializedError => {
  if (error instanceof AnnotaurError) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      ...(error.cause === undefined ? {} : { cause: serializeCause(error.cause) }),
    };
  }

  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.cause === undefined ? {} : { cause: serializeCause(error.cause) }),
    };
  }

  return {
    name: 'Error',
    message: typeof error === 'string' ? error : 'Unknown error',
  };
};

export const deserializeError = (serialized: SerializedError): MessagingError => {
  const cause = deserializeCause(serialized.cause);
  const error = new MessagingError(serialized.code ?? 'messaging/error', serialized.message, {
    ...(cause === undefined ? {} : { cause }),
  });
  error.name = serialized.name;
  return error;
};

export const isWireRequest = (value: unknown): value is WireRequest =>
  isRecord(value) &&
  value.kind === 'annotaur:request' &&
  typeof value.requestId === 'string' &&
  isRecord(value.payload) &&
  typeof value.payload.type === 'string' &&
  typeof value.payload.requestId === 'string';

export const isWireResponse = (value: unknown): value is WireResponse => {
  if (
    !isRecord(value) ||
    value.kind !== 'annotaur:response' ||
    typeof value.requestId !== 'string' ||
    typeof value.ok !== 'boolean'
  ) {
    return false;
  }

  if (value.ok) {
    return 'payload' in value;
  }

  return isSerializedError(value.error);
};

export const isWireEvent = (value: unknown): value is WireEvent =>
  isRecord(value) &&
  value.kind === 'annotaur:event' &&
  isRecord(value.payload) &&
  typeof value.payload.type === 'string';

const serializeCause = (cause: unknown): SerializedError | string => {
  if (cause instanceof Error) {
    return serializeError(cause);
  }

  if (typeof cause === 'string') {
    return cause;
  }

  return String(cause);
};

const deserializeCause = (
  cause: SerializedError | string | undefined,
): MessagingError | string | undefined => {
  if (cause === undefined || typeof cause === 'string') {
    return cause;
  }

  return deserializeError(cause);
};

const isSerializedError = (value: unknown): value is SerializedError => {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.message !== 'string') {
    return false;
  }

  if ('code' in value && value.code !== undefined && typeof value.code !== 'string') {
    return false;
  }

  if (!('cause' in value) || value.cause === undefined || typeof value.cause === 'string') {
    return true;
  }

  return isSerializedError(value.cause);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
