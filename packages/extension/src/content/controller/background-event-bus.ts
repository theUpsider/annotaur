import type { BackgroundEvent } from '@shared/messages.js';

import { subscribeBackgroundEvents } from '@/messaging/client.js';

export type BackgroundEventType = BackgroundEvent['type'];
export type BackgroundEventFor<TType extends BackgroundEventType> = Extract<
  BackgroundEvent,
  { readonly type: TType }
>;
export type BackgroundEventHandler<TType extends BackgroundEventType> = (
  event: BackgroundEventFor<TType>,
) => void;

export interface BackgroundEventBus {
  on<TType extends BackgroundEventType>(
    type: TType,
    handler: BackgroundEventHandler<TType>,
  ): () => void;
  dispose(): void;
}

export class RuntimeBackgroundEventBus implements BackgroundEventBus {
  private readonly handlers = new Map<BackgroundEventType, Set<(event: BackgroundEvent) => void>>();
  private readonly unsubscribe: () => void;

  constructor(
    subscribe: (
      handler: (event: BackgroundEvent) => void,
    ) => () => void = subscribeBackgroundEvents,
  ) {
    this.unsubscribe = subscribe((event) => this.dispatch(event));
  }

  on<TType extends BackgroundEventType>(
    type: TType,
    handler: BackgroundEventHandler<TType>,
  ): () => void {
    const handlers = this.handlers.get(type) ?? new Set<(event: BackgroundEvent) => void>();
    const wrapped = handler as (event: BackgroundEvent) => void;
    handlers.add(wrapped);
    this.handlers.set(type, handlers);
    return () => {
      handlers.delete(wrapped);
    };
  }

  dispose(): void {
    this.unsubscribe();
    this.handlers.clear();
  }

  private dispatch(event: BackgroundEvent): void {
    const handlers = this.handlers.get(event.type);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      handler(event);
    }
  }
}
