import type { BackgroundEvent } from '@shared/index.js';

export interface AnnotationEventEmitter {
  emit(event: BackgroundEvent): void;
  subscribe?(listener: (event: BackgroundEvent) => void): () => void;
}

export class InMemoryAnnotationEventEmitter implements AnnotationEventEmitter {
  readonly events: BackgroundEvent[] = [];
  readonly #listeners = new Set<(event: BackgroundEvent) => void>();

  emit(event: BackgroundEvent): void {
    this.events.push(event);
    this.#listeners.forEach((listener) => listener(event));
  }

  subscribe(listener: (event: BackgroundEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clear(): void {
    this.events.length = 0;
  }
}

export class BroadcastAnnotationEventEmitter implements AnnotationEventEmitter {
  readonly #listeners = new Set<(event: BackgroundEvent) => void>();

  emit(event: BackgroundEvent): void {
    this.#listeners.forEach((listener) => listener(event));
    void import('@/messaging/server.js').then(({ broadcastBackgroundEvent }) =>
      broadcastBackgroundEvent(event),
    );
  }

  subscribe(listener: (event: BackgroundEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
