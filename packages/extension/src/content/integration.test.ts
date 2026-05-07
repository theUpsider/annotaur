import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AnchorBundle } from '@shared/anchor.js';
import type { Annotation } from '@shared/annotation.js';
import type { BackgroundEvent, BackgroundRequest, ResponseFor } from '@shared/messages.js';

import { annotation as baseAnnotation, fixedAnnotationId } from '../../tests/fixtures/messages.js';
import { ContentController } from './controller/content-controller.js';
import { registerAnnotaurToolbar, type AnnotaurToolbar } from './toolbar/annotaur-toolbar.js';
import type {
  HighlightEventHandler,
  HighlightEventType,
  HighlightRenderer,
} from './highlight/index.js';
import type { AnnotationId } from '@shared/ids.js';
import type { ResolvedAnchor } from './anchoring/index.js';

class IntegrationRenderer implements HighlightRenderer {
  readonly render = vi.fn();
  readonly remove = vi.fn();
  readonly clear = vi.fn();
  readonly reconcile = vi.fn();
  readonly dispose = vi.fn();
  readonly ids: AnnotationId[] = [];
  private readonly handlers = new Map<
    HighlightEventType,
    Set<HighlightEventHandler<HighlightEventType>>
  >();

  list(): readonly AnnotationId[] {
    return this.ids;
  }

  on<TEvent extends HighlightEventType>(
    event: TEvent,
    handler: HighlightEventHandler<TEvent>,
  ): () => void {
    const handlers =
      this.handlers.get(event) ?? new Set<HighlightEventHandler<HighlightEventType>>();
    handlers.add(handler);
    this.handlers.set(event, handlers);
    return () => handlers.delete(handler);
  }
}

class IntegrationBus {
  private readonly handlers = new Map<string, Set<(event: never) => void>>();
  readonly dispose = vi.fn();

  on(type: string, handler: (event: never) => void): () => void {
    const handlers = this.handlers.get(type) ?? new Set<(event: never) => void>();
    handlers.add(handler);
    this.handlers.set(type, handlers);
    return () => handlers.delete(handler);
  }

  broadcast(event: BackgroundEvent): void {
    for (const handler of this.handlers.get(event.type) ?? []) {
      handler(event as never);
    }
  }
}

const anchor = [{ kind: 'text-position', start: 0, end: 5 }] as const satisfies AnchorBundle;

const textRange = (): Range => {
  const text = document.querySelector('#target')?.firstChild;
  expect(text).toBeInstanceOf(Text);
  const range = document.createRange();
  range.setStart(text!, 0);
  range.setEnd(text!, 5);
  range.getBoundingClientRect = () => new DOMRect(100, 100, 80, 20);
  return range;
};

const selectText = (): void => {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(textRange());
};

const createHarness = (stored: readonly Annotation[] = []) => {
  document.body.innerHTML = '<main><p id="target">Hello annotated page</p></main>';
  const renderer = new IntegrationRenderer();
  const bus = new IntegrationBus();
  registerAnnotaurToolbar();
  const toolbar = document.createElement('annotaur-toolbar') as AnnotaurToolbar;
  const requests: BackgroundRequest[] = [];
  const created = { ...baseAnnotation, color: 'yellow' as const, anchors: anchor };
  const messaging = {
    async request<Request extends BackgroundRequest>(
      request: Request,
    ): Promise<ResponseFor<Request['type']>> {
      requests.push(request);
      if (request.type === 'meta.get') {
        return {
          type: 'meta.get',
          requestId: request.requestId,
          syncIntervalMinutes: 5,
          defaultColor: 'yellow',
          schemaVersion: 1,
          lastSyncedAt: null,
        } as ResponseFor<Request['type']>;
      }
      if (request.type === 'annotations.list') {
        return {
          type: 'annotations.list',
          requestId: request.requestId,
          annotations: stored,
        } as ResponseFor<Request['type']>;
      }
      if (request.type === 'annotations.create') {
        const response: ResponseFor<'annotations.create'> = {
          type: 'annotations.create',
          requestId: request.requestId,
          annotation: created,
        };
        return response as ResponseFor<Request['type']>;
      }
      throw new Error(`unexpected request ${request.type}`);
    },
    async emit(): Promise<void> {
      return undefined;
    },
  };
  const controller = new ContentController({
    messaging,
    backgroundEvents: bus,
    renderer,
    toolbar,
    document,
    anchoring: {
      describe: vi.fn(() => anchor),
      resolve: vi.fn(
        (): ResolvedAnchor => ({
          range: textRange(),
          strategy: 'text-position',
          confidence: 'exact',
        }),
      ),
    },
    canonicalizeUrl: (url) => url,
  });
  return { controller, renderer, bus, toolbar, requests, created };
};

describe('content integration', () => {
  afterEach(() => {
    vi.useRealTimers();
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });

  it('loads empty state with toolbar hidden and no highlights', async () => {
    const { controller, renderer, toolbar } = createHarness();

    await controller.init();

    expect(toolbar.isConnected).toBe(true);
    expect(toolbar.dataset.visible).not.toBe('true');
    expect(renderer.render).not.toHaveBeenCalled();
    controller.dispose();
  });

  it('renders stored annotations, creates from toolbar/command, reconciles deletion, and hides on clear/Escape', async () => {
    vi.useFakeTimers();
    const { controller, renderer, bus, toolbar, requests, created } = createHarness([
      baseAnnotation,
    ]);
    await controller.init();
    expect(renderer.render).toHaveBeenCalledWith(
      expect.objectContaining({ id: baseAnnotation.id, color: baseAnnotation.color }),
    );

    selectText();
    document.dispatchEvent(new Event('selectionchange'));
    await vi.advanceTimersByTimeAsync(80);
    expect(toolbar.dataset.visible).toBe('true');

    toolbar.shadowRoot?.querySelector<HTMLButtonElement>('[data-color="yellow"]')?.click();
    await Promise.resolve();
    expect(requests.at(-1)).toMatchObject({ type: 'annotations.create' });

    bus.broadcast({ type: 'annotation.created', annotation: created });
    expect(renderer.render).toHaveBeenCalledWith(
      expect.objectContaining({ id: fixedAnnotationId }),
    );

    bus.broadcast({
      type: 'annotation.deleted',
      id: fixedAnnotationId,
      documentId: created.documentId,
    });
    expect(renderer.remove).toHaveBeenCalledWith(fixedAnnotationId);

    selectText();
    bus.broadcast({ type: 'command.create-annotation', source: 'shortcut' });
    await Promise.resolve();
    expect(requests.filter((request) => request.type === 'annotations.create')).toHaveLength(2);

    window.getSelection()?.removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    await vi.advanceTimersByTimeAsync(80);
    expect(toolbar.dataset.visible).toBe('false');

    selectText();
    document.dispatchEvent(new Event('selectionchange'));
    await vi.advanceTimersByTimeAsync(80);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(toolbar.dataset.visible).toBe('false');
    controller.dispose();
  });
});
