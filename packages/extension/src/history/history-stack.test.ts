import { describe, expect, it, vi } from 'vitest';

import type { Command, CommandContext, CommandOutcome } from './commands/types.js';
import { InMemoryHistoryStack } from './history-stack.js';

describe('InMemoryHistoryStack', () => {
  it('pushes and performs undo then redo', async () => {
    /** @requirement FR-123 FR-124 */
    const stack = new InMemoryHistoryStack();
    const cmd = command('one');
    stack.push(cmd);
    await expect(stack.undo(ctx)).resolves.toMatchObject({ ok: true });
    expect(stack.canRedo()).toBe(true);
    await expect(stack.redo(ctx)).resolves.toMatchObject({ ok: true });
    expect(stack.canUndo()).toBe(true);
  });

  it('capacity evicts the oldest undo entry', () => {
    /** @requirement FR-128 */
    const stack = new InMemoryHistoryStack({ capacity: 2 });
    stack.push(command('one'));
    stack.push(command('two'));
    stack.push(command('three'));
    expect(stack.snapshot().undo.map((item) => item.description)).toEqual(['two', 'three']);
  });

  it('push clears redo stack', async () => {
    const stack = new InMemoryHistoryStack();
    stack.push(command('one'));
    await stack.undo(ctx);
    expect(stack.canRedo()).toBe(true);
    stack.push(command('two'));
    expect(stack.canRedo()).toBe(false);
  });

  it('undo on empty returns empty reason', async () => {
    const stack = new InMemoryHistoryStack();
    await expect(stack.undo(ctx)).resolves.toEqual({ ok: false, reason: 'empty' });
  });

  it('redo on empty returns empty reason', async () => {
    const stack = new InMemoryHistoryStack();
    await expect(stack.redo(ctx)).resolves.toEqual({ ok: false, reason: 'empty' });
  });

  it('busy guard rejects concurrent undo', async () => {
    const stack = new InMemoryHistoryStack();
    let release!: () => void;
    stack.push(
      command(
        'slow',
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, affectedIds: ['ann_1'] });
          }),
      ),
    );
    const first = stack.undo(ctx);
    await expect(stack.undo(ctx)).resolves.toEqual({ ok: false, reason: 'busy' });
    release();
    await first;
  });

  it('subscribe fires immediately and on push', () => {
    const stack = new InMemoryHistoryStack();
    const listener = vi.fn();
    stack.subscribe(listener);
    stack.push(command('one'));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('subscribe fires on undo and redo changes', async () => {
    const stack = new InMemoryHistoryStack();
    const listener = vi.fn();
    stack.subscribe(listener);
    stack.push(command('one'));
    await stack.undo(ctx);
    await stack.redo(ctx);
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('subscribe fires on clear even when empty', () => {
    const stack = new InMemoryHistoryStack();
    const listener = vi.fn();
    stack.subscribe(listener);
    stack.clear();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('foreign-modification keeps undo entry on top', async () => {
    /** @requirement NFR-039 */
    const stack = new InMemoryHistoryStack();
    stack.push(command('one', async () => ({ ok: false, reason: 'foreign-modification' })));
    await stack.undo(ctx);
    expect(stack.peekUndo()?.description).toBe('one');
  });

  it('storage-error keeps redo entry on top', async () => {
    const stack = new InMemoryHistoryStack();
    stack.push(command('one'));
    await stack.undo(ctx);
    const redo = stack.peekRedo()!;
    vi.spyOn(redo, 'apply').mockResolvedValue({ ok: false, reason: 'storage-error' });
    await stack.redo(ctx);
    expect(stack.peekRedo()).toBe(redo);
  });

  it('peekUndo and peekRedo expose top commands only', async () => {
    const stack = new InMemoryHistoryStack();
    stack.push(command('one'));
    stack.push(command('two'));
    expect(stack.peekUndo()?.description).toBe('two');
    await stack.undo(ctx);
    expect(stack.peekRedo()?.description).toBe('two');
  });

  it('snapshot returns command summaries without behavior', () => {
    const stack = new InMemoryHistoryStack();
    stack.push(command('one'));
    expect(stack.snapshot().undo[0]).toMatchObject({
      kind: 'updateAnnotation',
      description: 'one',
    });
  });

  it('unsubscribe stops listener updates', () => {
    const stack = new InMemoryHistoryStack();
    const listener = vi.fn();
    const unsubscribe = stack.subscribe(listener);
    unsubscribe();
    stack.push(command('one'));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reports depth, redoDepth, and configured capacity', async () => {
    const stack = new InMemoryHistoryStack({ capacity: 3 });
    stack.push(command('one'));
    await stack.undo(ctx);
    expect(stack.depth()).toBe(0);
    expect(stack.redoDepth()).toBe(1);
    expect(stack.capacity()).toBe(3);
  });

  it('removes commands from undo and redo stacks by id', async () => {
    const stack = new InMemoryHistoryStack();
    stack.push(command('one'));
    expect(stack.remove('cmd_one')).toBe(true);
    stack.push(command('two'));
    await stack.undo(ctx);
    expect(stack.remove('cmd_two')).toBe(true);
    expect(stack.remove('cmd_missing')).toBe(false);
  });

  it('clears redo stack independently', async () => {
    const stack = new InMemoryHistoryStack();
    stack.push(command('one'));
    await stack.undo(ctx);
    stack.clearRedo();
    expect(stack.canRedo()).toBe(false);
  });
});

const ctx = { annotationsService: {} } as CommandContext;

const command = (
  description: string,
  revert: () => Promise<CommandOutcome> = async () => ({ ok: true, affectedIds: ['ann_1'] }),
): Command => ({
  id: `cmd_${description}`,
  kind: 'updateAnnotation',
  createdAt: 1,
  description,
  apply: async () => ({ ok: true, affectedIds: ['ann_1'] }),
  revert,
});
