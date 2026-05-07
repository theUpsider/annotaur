// @requirement FR-123 FR-129 FR-127 NFR-039

import type { Annotation, BackgroundEvent } from '@shared/index.js';

import type { AnnotationEventEmitter } from '@/core/annotations/index.js';

import {
  createBulkDeleteCommand,
  createBulkImportCommand,
  createBulkUpdateColorCommand,
  createBulkUpdateTagsCommand,
  createCreateAnnotationCommand,
  createDeleteAnnotationCommand,
  createUpdateAnnotationCommand,
} from './commands/factory.js';
import type { Command } from './commands/types.js';
import type { HistoryStack } from './history-stack.js';

export interface HistoryRecorderOptions {
  readonly documentForAnnotation?: (
    annotation: Annotation,
  ) => Promise<{ readonly url: string; readonly title: string } | null>;
  readonly isInternalEvent?: (event: BackgroundEvent) => boolean;
}

export class HistoryRecorder {
  #suppressed = 0;
  #unsubscribe: (() => void) | undefined;
  readonly #known = new Map<string, Annotation>();

  constructor(
    private readonly events: AnnotationEventEmitter,
    private readonly stack: Pick<HistoryStack, 'push'>,
    private readonly options: HistoryRecorderOptions = {},
  ) {}

  start(): void {
    if (this.#unsubscribe !== undefined) return;
    this.#unsubscribe = this.events.subscribe?.((event) => void this.record(event));
  }

  stop(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
  }

  async runWithoutRecording<T>(fn: () => Promise<T>): Promise<T> {
    this.#suppressed += 1;
    try {
      return await fn();
    } finally {
      this.#suppressed -= 1;
    }
  }

  async record(event: BackgroundEvent): Promise<void> {
    if (this.options.isInternalEvent?.(event) === true) return;
    if (!isAnnotationEvent(event) || isDerivedSingleFromBulk(event, this.#known)) {
      this.#remember(event);
      return;
    }
    if (this.#suppressed > 0 || (event.origin ?? 'user') !== 'user') {
      this.#remember(event);
      return;
    }
    this.#remember(event);
    const command = await this.#commandFor(event);
    if (command !== undefined) this.stack.push(command);
  }

  seed(annotations: readonly Annotation[]): void {
    annotations.forEach((annotation) => this.#known.set(annotation.id, clone(annotation)));
  }

  async #commandFor(event: AnnotationHistoryEvent): Promise<Command | undefined> {
    if (event.type === 'annotation.created') {
      const target = await this.options.documentForAnnotation?.(event.annotation);
      return createCreateAnnotationCommand({
        created: event.annotation,
        input: {
          url: target?.url ?? `annotaur://document/${event.annotation.documentId}`,
          title: target?.title ?? 'Annotation document',
          selectedText: event.annotation.selectedText,
          anchors: event.annotation.anchors,
          kind: event.annotation.kind,
          color: event.annotation.color,
          note: event.annotation.note,
          tags: event.annotation.tags,
          favorite: event.annotation.favorite,
        },
      });
    }
    if (event.type === 'annotation.updated') {
      const before = this.#known.get(event.annotation.id);
      if (before === undefined) return undefined;
      return createUpdateAnnotationCommand({
        before,
        after: event.annotation,
        patch: diffPatch(before, event.annotation),
      });
    }
    if (event.type === 'annotation.deleted') {
      const deleted = event.annotation ?? this.#known.get(event.id);
      if (deleted === undefined) return undefined;
      return createDeleteAnnotationCommand({ deleted });
    }
    if (event.type === 'annotation.bulkImported')
      return createBulkImportCommand({ imported: event.annotations });
    if (event.type === 'annotation.bulkDeleted')
      return createBulkDeleteCommand({ deleted: event.annotations });
    if (event.type === 'annotation.bulkUpdated') {
      const before = event.annotations
        .map((annotation) => this.#known.get(annotation.id))
        .filter((annotation): annotation is Annotation => annotation !== undefined);
      if (before.length !== event.annotations.length) return undefined;
      // Decision: recorder detects one bulk envelope from AnnotationsService and pushes exactly one history command.
      if (event.change.color !== undefined) {
        return createBulkUpdateColorCommand({
          before,
          after: event.annotations,
          color: event.change.color,
        });
      }
      if (event.change.tags !== undefined) {
        return createBulkUpdateTagsCommand({
          before,
          after: event.annotations,
          tagIds: event.change.tags,
        });
      }
    }
    return undefined;
  }

  #remember(event: BackgroundEvent): void {
    if (event.type === 'annotation.created' || event.type === 'annotation.updated') {
      this.#known.set(event.annotation.id, clone(event.annotation));
    } else if (event.type === 'annotation.deleted') {
      const source = event.annotation ?? this.#known.get(event.id);
      if (source !== undefined) this.#known.set(event.id, clone(source));
    } else if (
      event.type === 'annotation.bulkImported' ||
      event.type === 'annotation.bulkUpdated' ||
      event.type === 'annotation.bulkDeleted'
    ) {
      event.annotations.forEach((annotation) => this.#known.set(annotation.id, clone(annotation)));
    }
  }
}

type AnnotationHistoryEvent = Extract<
  BackgroundEvent,
  {
    readonly type:
      | 'annotation.created'
      | 'annotation.updated'
      | 'annotation.deleted'
      | 'annotation.bulkImported'
      | 'annotation.bulkUpdated'
      | 'annotation.bulkDeleted';
  }
>;

const isAnnotationEvent = (event: BackgroundEvent): event is AnnotationHistoryEvent =>
  event.type === 'annotation.created' ||
  event.type === 'annotation.updated' ||
  event.type === 'annotation.deleted' ||
  event.type === 'annotation.bulkImported' ||
  event.type === 'annotation.bulkUpdated' ||
  event.type === 'annotation.bulkDeleted';

const isDerivedSingleFromBulk = (
  event: AnnotationHistoryEvent,
  known: ReadonlyMap<string, Annotation>,
): boolean => {
  if (event.type !== 'annotation.updated' && event.type !== 'annotation.deleted') return false;
  const previous =
    event.type === 'annotation.updated' ? known.get(event.annotation.id) : known.get(event.id);
  if (previous === undefined) return false;
  const next = event.type === 'annotation.updated' ? event.annotation : event.annotation;
  if (next === undefined) return false;
  return previous.updatedAt === next.updatedAt && previous.revision === next.revision;
};

const diffPatch = (before: Annotation, after: Annotation) => ({
  ...(before.kind === after.kind ? {} : { kind: after.kind }),
  ...(before.color === after.color ? {} : { color: after.color }),
  ...(before.note === after.note ? {} : { note: after.note }),
  ...(sameArray(before.tags, after.tags) ? {} : { tags: after.tags }),
  ...(before.favorite === after.favorite ? {} : { favorite: after.favorite }),
  ...(JSON.stringify(before.anchors) === JSON.stringify(after.anchors)
    ? {}
    : { anchors: after.anchors }),
});

const sameArray = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((value, index) => right[index] === value);

const clone = (annotation: Annotation): Annotation => ({
  ...annotation,
  tags: [...annotation.tags],
  anchors: [...annotation.anchors] as Annotation['anchors'],
});
