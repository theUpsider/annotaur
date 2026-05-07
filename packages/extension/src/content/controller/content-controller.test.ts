import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  annotation as baseAnnotation,
  fixedAnnotationId,
} from '../../../tests/fixtures/messages.js';
import { ContentController, type ContentControllerDeps } from './content-controller.js';

import type { Annotation, AnnotationColor } from '@shared/annotation.js';
import type { AnchorBundle } from '@shared/anchor.js';
import type { BackgroundEvent, BackgroundRequest, ResponseFor } from '@shared/messages.js';
import type { AnnotationId } from '@shared/ids.js';
import type { ResolvedAnchor } from '../anchoring/index.js';
import type { AnnotationToolbarElement } from '../toolbar/index.js';
import type {
  HighlightEventHandler,
  HighlightEventType,
  HighlightRenderer,
} from '../highlight/index.js';

class FakeToolbarElement extends HTMLElement {
  readonly handlers = new Map<string, Set<(value: never) => void>>();
  readonly showAt = vi.fn();
  readonly hide = vi.fn();
  readonly openNoteEditor = vi.fn();

  on(event: string, handler: (value: never) => void): () => void {
    const handlers = this.handlers.get(event) ?? new Set<(value: never) => void>();
    handlers.add(handler);
    this.handlers.set(event, handlers);
    return () => handlers.delete(handler);
  }

  emit(event: string, value?: unknown): void {
    for (const handler of this.handlers.get(event) ?? []) {
      handler(value as never);
    }
  }
}

if (!customElements.get('annotaur-fake-toolbar')) {
  customElements.define('annotaur-fake-toolbar', FakeToolbarElement);
}

class FakeEventBus {
  readonly handlers = new Map<string, Set<(event: never) => void>>();
  readonly dispose = vi.fn();

  on(type: string, handler: (event: never) => void): () => void {
    const handlers = this.handlers.get(type) ?? new Set<(event: never) => void>();
    handlers.add(handler);
    this.handlers.set(type, handlers);
    return () => handlers.delete(handler);
  }

  emit(event: BackgroundEvent): void {
    for (const handler of this.handlers.get(event.type) ?? []) {
      handler(event as never);
    }
  }
}

class FakeRenderer implements HighlightRenderer {
  readonly render = vi.fn();
  readonly remove = vi.fn();
  readonly clear = vi.fn();
  readonly reconcile = vi.fn();
  readonly dispose = vi.fn();
  readonly handlers = new Map<HighlightEventType, Set<HighlightEventHandler<HighlightEventType>>>();

  list(): readonly AnnotationId[] {
    return [];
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

  emitClick(): void {
    for (const handler of this.handlers.get('click') ?? []) {
      handler({
        type: 'click',
        id: fixedAnnotationId,
        clientX: 10,
        clientY: 11,
        targetRect: new DOMRect(1, 2, 3, 4),
      });
    }
  }
}

const anchor = [{ kind: 'text-position', start: 0, end: 5 }] as const satisfies AnchorBundle;

const createRange = (): Range => {
  const text = document.querySelector('p')?.firstChild;
  expect(text).toBeInstanceOf(Text);
  const range = document.createRange();
  range.setStart(text!, 0);
  range.setEnd(text!, 5);
  range.getBoundingClientRect = () => new DOMRect(20, 30, 40, 10);
  return range;
};

const selectText = (): Range => {
  const range = createRange();
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return range;
};

const createHarness = (annotations: readonly Annotation[] = []) => {
  document.body.innerHTML = '<p>Hello annotated world</p>';
  document.title = 'Doc title';
  const toolbar = document.createElement('annotaur-fake-toolbar') as FakeToolbarElement;
  const renderer = new FakeRenderer();
  const events = new FakeEventBus();
  const requests: BackgroundRequest[] = [];
  const emitted: BackgroundEvent[] = [];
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
          defaultColor: 'blue',
          schemaVersion: 1,
          lastSyncedAt: null,
        } as ResponseFor<Request['type']>;
      }
      if (request.type === 'annotations.list') {
        return {
          type: 'annotations.list',
          requestId: request.requestId,
          annotations,
        } as ResponseFor<Request['type']>;
      }
      if (request.type === 'annotations.create') {
        return {
          type: 'annotations.create',
          requestId: request.requestId,
          annotation: {
            ...baseAnnotation,
            color: request.input.color ?? 'yellow',
            anchors: request.input.anchors,
          },
        } as ResponseFor<Request['type']>;
      }
      if (request.type === 'annotations.update') {
        return {
          type: 'annotations.update',
          requestId: request.requestId,
          annotation: { ...baseAnnotation, note: request.patch.note ?? '' },
        } as ResponseFor<Request['type']>;
      }
      throw new Error(`unexpected request ${request.type}`);
    },
    async emit(event: BackgroundEvent): Promise<void> {
      emitted.push(event);
    },
  };
  const deps: ContentControllerDeps = {
    messaging,
    backgroundEvents: events,
    renderer,
    toolbar: toolbar as AnnotationToolbarElement,
    document,
    anchoring: {
      describe: vi.fn(() => anchor),
      resolve: vi.fn(
        (): ResolvedAnchor => ({
          range: createRange(),
          strategy: 'text-position',
          confidence: 'exact',
        }),
      ),
    },
    canonicalizeUrl: vi.fn((url: string) => url.replace(/#.*$/u, '')),
  };
  const controller = new ContentController(deps);
  return { controller, toolbar, renderer, events, requests, emitted, deps };
};

describe('ContentController', () => {
  afterEach(() => {
    vi.useRealTimers();
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });

  it('initializes meta/list requests, appends toolbar, and renders resolved annotations', async () => {
    const { controller, toolbar, renderer, requests } = createHarness([baseAnnotation]);

    await controller.init();

    expect(toolbar.isConnected).toBe(true);
    expect(requests.map((request) => request.type)).toEqual(['meta.get', 'annotations.list']);
    expect(renderer.render).toHaveBeenCalledWith(
      expect.objectContaining({ id: baseAnnotation.id, color: baseAnnotation.color }),
    );
  });

  it('shows and hides toolbar for debounced selection changes and Escape/outside clicks', async () => {
    vi.useFakeTimers();
    const { controller, toolbar } = createHarness();
    await controller.init();
    selectText();

    document.dispatchEvent(new Event('selectionchange'));
    await vi.advanceTimersByTimeAsync(80);
    expect(toolbar.showAt).toHaveBeenCalledWith(expect.any(DOMRect), { defaultColor: 'blue' });

    window.getSelection()?.removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    await vi.advanceTimersByTimeAsync(80);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(toolbar.hide).toHaveBeenCalledTimes(3);
  });

  it('creates highlights from toolbar colors and commands', async () => {
    const { controller, toolbar, events, requests } = createHarness();
    await controller.init();
    selectText();

    toolbar.emit('color', 'green' satisfies AnnotationColor);
    await Promise.resolve();
    events.emit({ type: 'command.create-annotation', source: 'shortcut' });
    await Promise.resolve();

    expect(requests.filter((request) => request.type === 'annotations.create')).toHaveLength(2);
    expect(requests.at(-1)).toMatchObject({
      type: 'annotations.create',
      input: { color: 'blue', selectedText: 'Hello' },
    });
  });

  it('creates notes then updates the pending annotation on save', async () => {
    const { controller, toolbar, requests } = createHarness();
    await controller.init();
    selectText();

    toolbar.emit('note');
    await vi.waitFor(() => {
      expect(toolbar.openNoteEditor).toHaveBeenCalled();
    });
    toolbar.emit('save-note', 'note text');
    await vi.waitFor(() => {
      expect(requests.map((request) => request.type)).toContain('annotations.update');
    });

    expect(requests.map((request) => request.type)).toContain('annotations.update');
    expect(requests.at(-1)).toMatchObject({
      type: 'annotations.update',
      id: baseAnnotation.id,
      patch: { note: 'note text', kind: 'note' },
    });
  });

  it('reconciles background updates, deletion, orphans, and renderer clicks', async () => {
    const { controller, events, renderer, emitted, deps } = createHarness();
    await controller.init();

    events.emit({ type: 'annotation.created', annotation: baseAnnotation });
    events.emit({ type: 'annotation.updated', annotation: { ...baseAnnotation, color: 'purple' } });
    vi.mocked(deps.anchoring.resolve).mockImplementation((bundle) =>
      bundle === anchor
        ? { range: createRange(), strategy: 'text-position', confidence: 'exact' }
        : null,
    );
    events.emit({
      type: 'annotation.created',
      annotation: { ...baseAnnotation, id: 'ann_orphan' as AnnotationId },
    });
    events.emit({
      type: 'annotation.deleted',
      id: baseAnnotation.id,
      documentId: baseAnnotation.documentId,
    });
    renderer.emitClick();

    expect(renderer.render).toHaveBeenCalledWith(expect.objectContaining({ color: 'purple' }));
    expect(renderer.reconcile).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ orphan: true })]),
    );
    expect(renderer.remove).toHaveBeenCalledWith(baseAnnotation.id);
    expect(emitted).toEqual([
      expect.objectContaining({ type: 'highlight.activated', id: fixedAnnotationId }),
    ]);
  });

  it('disposes subscriptions, renderer, bus, timer, and toolbar', async () => {
    vi.useFakeTimers();
    const { controller, renderer, events, toolbar } = createHarness();
    await controller.init();
    document.dispatchEvent(new Event('selectionchange'));

    controller.dispose();
    await vi.advanceTimersByTimeAsync(80);
    controller.dispose();

    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(events.dispose).toHaveBeenCalledTimes(1);
    expect(toolbar.isConnected).toBe(false);
  });
});
