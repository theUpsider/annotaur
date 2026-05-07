import { describe, expect, it, vi } from 'vitest';

import { InMemoryAnnotationEventEmitter } from '@/core/annotations/index.js';

import type { Command, CommandContext, CommandOutcome } from './commands/types.js';
import { HistoryEngine } from './engine.js';
import { InMemoryHistoryStack } from './history-stack.js';

describe('HistoryEngine', () => {
  it('undo updates state snapshot', async () => {
    /** @requirement FR-123 */
    const { engine, stack } = harness();
    stack.push(command('Edit annotation'));
    await engine.undo();
    expect(engine.getStateSnapshot()).toMatchObject({
      canUndo: false,
      canRedo: true,
      redoDepth: 1,
    });
  });

  it('redo updates state snapshot', async () => {
    /** @requirement FR-124 */
    const { engine, stack } = harness();
    stack.push(command('Edit annotation'));
    await engine.undo();
    await engine.redo();
    expect(engine.getStateSnapshot()).toMatchObject({ canUndo: true, canRedo: false, depth: 1 });
  });

  it('clear empties both stacks', async () => {
    /** @requirement FR-049 */
    const { engine, stack } = harness();
    stack.push(command('Edit annotation'));
    await engine.undo();
    engine.clear();
    expect(engine.getStateSnapshot()).toMatchObject({ depth: 0, redoDepth: 0 });
  });

  it('emits history.changed events when stack changes', () => {
    const { engine, events, stack } = harness();
    engine.start();
    events.emit.mockClear();
    stack.push(command('Edit annotation'));
    expect(events.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'history.changed' }));
  });

  it('reports busy signal from stack', async () => {
    const { engine, stack } = harness();
    let release!: () => void;
    stack.push(
      command(
        'Slow',
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, affectedIds: ['ann_1'] });
          }),
      ),
    );
    const first = engine.undo();
    await expect(engine.undo()).resolves.toMatchObject({ outcome: { ok: false, reason: 'busy' } });
    release();
    await first;
  });

  it('foreign-modification does not pop undo command', async () => {
    /** @requirement NFR-039 */
    const { engine, stack } = harness();
    stack.push(
      command('Edit annotation', async () => ({ ok: false, reason: 'foreign-modification' })),
    );
    await engine.undo();
    expect(engine.getStateSnapshot()).toMatchObject({
      canUndo: true,
      undoDescription: 'Edit annotation',
    });
  });

  it('returns descriptions with successful undo', async () => {
    const { engine, stack } = harness();
    stack.push(command('Delete annotation'));
    await expect(engine.undo()).resolves.toMatchObject({ description: 'Delete annotation' });
  });

  it('returns descriptions with successful redo', async () => {
    const { engine, stack } = harness();
    stack.push(command('Delete annotation'));
    await engine.undo();
    await expect(engine.redo()).resolves.toMatchObject({ description: 'Delete annotation' });
  });

  it('start and stop delegate recorder subscription lifecycle', () => {
    const emitter = new InMemoryAnnotationEventEmitter();
    const subscribe = vi.spyOn(emitter, 'subscribe');
    const { engine } = harness(emitter);
    engine.start();
    engine.stop();
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  it('empty undo returns labelled outcome', async () => {
    const { engine } = harness();
    await expect(engine.undo()).resolves.toMatchObject({
      outcome: { ok: false, reason: 'empty' },
      description: 'Nothing to replay',
    });
  });
});

const harness = (emitter = new InMemoryAnnotationEventEmitter()) => {
  const stack = new InMemoryHistoryStack();
  const events = { emit: vi.fn() };
  const engine = new HistoryEngine(emitter, { annotationsService: {} } as CommandContext, events, {
    stack,
  });
  return { engine, stack, events };
};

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
