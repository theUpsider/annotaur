import type { BackgroundEvent, BackgroundRequest, ResponseFor } from '@shared/messages.js';

import { sendBackgroundRequest } from '@/messaging/client.js';

export interface MessagingClient {
  request<Request extends BackgroundRequest>(
    request: Request,
  ): Promise<ResponseFor<Request['type']>>;
  emit(event: BackgroundEvent): Promise<void>;
}

export class ExtensionMessagingClient implements MessagingClient {
  request<Request extends BackgroundRequest>(
    request: Request,
  ): Promise<ResponseFor<Request['type']>> {
    return sendBackgroundRequest(request);
  }

  async emit(event: BackgroundEvent): Promise<void> {
    // Decision: highlight activation is a content-originated BackgroundEvent relayed by BG via a
    // generic events.emit request. It is not persisted and needs no AnnotationService method.
    await sendBackgroundRequest({
      type: 'events.emit',
      requestId: `event-${crypto.randomUUID()}`,
      event,
    });
  }
}
