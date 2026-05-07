// @requirement FR-123 FR-124 FR-128 FR-129 FR-127 NFR-039

import type { HistorySnapshot } from '@shared/index.js';

import type { Command, CommandContext, CommandOutcome, CommandSummary } from './commands/types.js';
import { failed, summarizeCommand } from './commands/types.js';

export interface HistoryStack {
  push(cmd: Command): void;
  canUndo(): boolean;
  canRedo(): boolean;
  depth(): number;
  redoDepth(): number;
  capacity(): number;
  peekUndo(): Command | undefined;
  peekRedo(): Command | undefined;
  remove(commandId: string): boolean;
  clearRedo(): void;
  undo(ctx: CommandContext): Promise<CommandOutcome>;
  redo(ctx: CommandContext): Promise<CommandOutcome>;
  clear(): void;
  snapshot(): HistorySnapshot;
  subscribe(listener: (snapshot: HistorySnapshot) => void): () => void;
}

export interface HistoryStackOptions {
  readonly capacity?: number;
}

export class InMemoryHistoryStack implements HistoryStack {
  readonly #undo: Command[] = [];
  readonly #redo: Command[] = [];
  readonly #listeners = new Set<(snapshot: HistorySnapshot) => void>();
  readonly #capacity: number;
  #running = false;

  constructor(options: HistoryStackOptions = {}) {
    // Decision: default history depth is 50 to satisfy FR-128 while bounding service-worker memory.
    this.#capacity = options.capacity ?? 50;
  }

  push(cmd: Command): void {
    this.#undo.push(cmd);
    while (this.#undo.length > this.#capacity) this.#undo.shift();
    this.#redo.length = 0;
    this.#publish();
  }

  canUndo(): boolean {
    return this.#undo.length > 0;
  }

  canRedo(): boolean {
    return this.#redo.length > 0;
  }

  depth(): number {
    return this.#undo.length;
  }

  redoDepth(): number {
    return this.#redo.length;
  }

  capacity(): number {
    return this.#capacity;
  }

  peekUndo(): Command | undefined {
    return this.#undo.at(-1);
  }

  peekRedo(): Command | undefined {
    return this.#redo.at(-1);
  }

  remove(commandId: string): boolean {
    const undoIndex = this.#undo.findIndex((command) => command.id === commandId);
    if (undoIndex >= 0) {
      this.#undo.splice(undoIndex, 1);
      this.#publish();
      return true;
    }
    const redoIndex = this.#redo.findIndex((command) => command.id === commandId);
    if (redoIndex >= 0) {
      this.#redo.splice(redoIndex, 1);
      this.#publish();
      return true;
    }
    return false;
  }

  clearRedo(): void {
    if (this.#redo.length === 0) {
      this.#publish();
      return;
    }
    this.#redo.length = 0;
    this.#publish();
  }

  async undo(ctx: CommandContext): Promise<CommandOutcome> {
    if (this.#running) return failed('busy');
    const command = this.peekUndo();
    if (command === undefined) return failed('empty');
    this.#running = true;
    try {
      const outcome = await command.revert(ctx);
      if (outcome.ok) {
        this.#undo.pop();
        this.#redo.push(command);
        this.#publish();
      }
      // Decision: foreign-modification stays on top so the user can retry after resolving sync state.
      return outcome;
    } finally {
      this.#running = false;
    }
  }

  async redo(ctx: CommandContext): Promise<CommandOutcome> {
    if (this.#running) return failed('busy');
    const command = this.peekRedo();
    if (command === undefined) return failed('empty');
    this.#running = true;
    try {
      const outcome = await command.apply(ctx);
      if (outcome.ok) {
        this.#redo.pop();
        this.#undo.push(command);
        this.#publish();
      }
      return outcome;
    } finally {
      this.#running = false;
    }
  }

  clear(): void {
    if (this.#undo.length === 0 && this.#redo.length === 0) {
      this.#publish();
      return;
    }
    this.#undo.length = 0;
    this.#redo.length = 0;
    this.#publish();
  }

  snapshot(): HistorySnapshot {
    return {
      undo: this.#undo.map(toSummary),
      redo: this.#redo.map(toSummary),
    };
  }

  subscribe(listener: (snapshot: HistorySnapshot) => void): () => void {
    this.#listeners.add(listener);
    listener(this.snapshot());
    return () => this.#listeners.delete(listener);
  }

  #publish(): void {
    const snapshot = this.snapshot();
    this.#listeners.forEach((listener) => listener(snapshot));
  }
}

const toSummary = (command: Command): CommandSummary => summarizeCommand(command);
