// @requirement FR-123 FR-124 FR-128 FR-127 NFR-039 FR-049

import type { BackgroundEvent, HistoryStateSnapshot } from '@shared/index.js';

import type { AnnotationEventEmitter } from '@/core/annotations/index.js';

import type { CommandContext, CommandOutcome } from './commands/types.js';
import { outcomeReasonLabel } from './commands/types.js';
import { InMemoryHistoryStack, type HistoryStack } from './history-stack.js';
import { HistoryRecorder, type HistoryRecorderOptions } from './recorder.js';

export interface HistoryEngineOptions extends HistoryRecorderOptions {
  readonly stack?: HistoryStack;
  readonly depth?: number;
}

export interface HistoryRunResult {
  readonly outcome: CommandOutcome;
  readonly description?: string;
}

export class HistoryEngine {
  readonly stack: HistoryStack;
  readonly recorder: HistoryRecorder;
  #historyUnsubscribe: (() => void) | undefined;

  constructor(
    events: AnnotationEventEmitter,
    private readonly ctx: CommandContext,
    private readonly eventBus: { readonly emit: (event: BackgroundEvent) => void },
    options: HistoryEngineOptions = {},
  ) {
    this.stack =
      options.stack ??
      new InMemoryHistoryStack(options.depth === undefined ? {} : { capacity: options.depth });
    this.recorder = new HistoryRecorder(events, this.stack, {
      ...options,
      isInternalEvent: (event) => event.type === 'history.changed',
    });
  }

  start(): void {
    this.#historyUnsubscribe ??= this.stack.subscribe(() => this.#emitChanged());
    this.recorder.start();
  }

  stop(): void {
    this.recorder.stop();
    this.#historyUnsubscribe?.();
    this.#historyUnsubscribe = undefined;
  }

  async undo(): Promise<HistoryRunResult> {
    const description = this.stack.peekUndo()?.description;
    const outcome = await this.recorder.runWithoutRecording(() => this.stack.undo(this.ctx));
    this.#emitChanged();
    return decorate(outcome, description);
  }

  async redo(): Promise<HistoryRunResult> {
    const description = this.stack.peekRedo()?.description;
    const outcome = await this.recorder.runWithoutRecording(() => this.stack.redo(this.ctx));
    this.#emitChanged();
    return decorate(outcome, description);
  }

  clear(): void {
    this.stack.clear();
  }

  getStateSnapshot(): HistoryStateSnapshot {
    const undo = this.stack.peekUndo();
    const redo = this.stack.peekRedo();
    const snapshot = this.stack.snapshot();
    return {
      canUndo: undo !== undefined,
      canRedo: redo !== undefined,
      ...(undo === undefined ? {} : { undoDescription: undo.description }),
      ...(redo === undefined ? {} : { redoDescription: redo.description }),
      depth: snapshot.undo.length,
      redoDepth: snapshot.redo.length,
    };
  }

  #emitChanged(): void {
    this.eventBus.emit({ type: 'history.changed', snapshot: this.getStateSnapshot() });
  }
}

const decorate = (outcome: CommandOutcome, description: string | undefined): HistoryRunResult => {
  if (outcome.ok) return description === undefined ? { outcome } : { outcome, description };
  return description === undefined
    ? { outcome, description: outcomeReasonLabel(outcome.reason) }
    : { outcome, description };
};

export const createHistoryEngine = (
  events: AnnotationEventEmitter,
  ctx: CommandContext,
  eventBus: { readonly emit: (event: BackgroundEvent) => void },
  options: HistoryEngineOptions = {},
): HistoryEngine => new HistoryEngine(events, ctx, eventBus, options);
