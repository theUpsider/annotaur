import { describe, expect, it, vi } from 'vitest';
import { annotationId, documentId, iso8601, tagId, type Annotation } from '@shared/index.js';

import { InMemoryAnnotationEventEmitter } from '@/core/annotations/index.js';

import { HistoryRecorder } from './recorder.js';
import type { Command } from './commands/types.js';

describe('HistoryRecorder', () => {
  it('records user create events as createAnnotation commands', async () => {
    /** @requirement FR-123 */
    const { events, push, recorder } = harness();
    recorder.start();
    events.emit({ type: 'annotation.created', annotation: ann() });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ kind: 'createAnnotation' }));
  });

  it('skips sync-origin events', async () => {
    /** @requirement NFR-039 */
    const { events, push, recorder } = harness();
    recorder.start();
    events.emit({ type: 'annotation.created', annotation: ann(), origin: 'sync' });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).not.toHaveBeenCalled();
  });

  it('runWithoutRecording suppresses recording', async () => {
    const { events, push, recorder } = harness();
    recorder.start();
    await recorder.runWithoutRecording(async () =>
      events.emit({ type: 'annotation.created', annotation: ann() }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(push).not.toHaveBeenCalled();
  });

  it('undo-origin events do not double-record', async () => {
    const { events, push, recorder } = harness();
    recorder.start();
    events.emit({ type: 'annotation.updated', annotation: ann(), origin: 'undo' });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).not.toHaveBeenCalled();
  });

  it('bulk import envelope produces a single command', async () => {
    /** @requirement FR-129 */
    const { events, push, recorder } = harness();
    recorder.start();
    events.emit({
      type: 'annotation.bulkImported',
      annotations: [ann({ id: annotationId('ann_1') }), ann({ id: annotationId('ann_2') })],
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bulkImport' }));
  });

  it('bulk updated color envelope produces one color command', async () => {
    const { events, push, recorder } = harness();
    recorder.seed([ann({ color: 'yellow' })]);
    recorder.start();
    events.emit({
      type: 'annotation.bulkUpdated',
      annotations: [ann({ color: 'blue', revision: 2 })],
      change: { color: 'blue' },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bulkUpdateColor' }));
  });

  it('bulk updated tags envelope produces one tags command', async () => {
    const { events, push, recorder } = harness();
    recorder.seed([ann({ tags: [] })]);
    recorder.start();
    events.emit({
      type: 'annotation.bulkUpdated',
      annotations: [ann({ tags: [tagId('tag_1')], revision: 2 })],
      change: { tags: [tagId('tag_1')] },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bulkUpdateTags' }));
  });

  it('bulk deleted envelope produces one delete command', async () => {
    const { events, push, recorder } = harness();
    recorder.start();
    events.emit({
      type: 'annotation.bulkDeleted',
      annotations: [ann({ deletedAt: iso8601('2026-05-07T01:00:00.000Z') })],
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ kind: 'bulkDelete' }));
  });

  it('rapid sequence preserves command order', async () => {
    const { events, push, recorder } = harness();
    recorder.start();
    events.emit({ type: 'annotation.created', annotation: ann({ id: annotationId('ann_1') }) });
    events.emit({ type: 'annotation.created', annotation: ann({ id: annotationId('ann_2') }) });
    await Promise.resolve();
    await Promise.resolve();
    const kinds = push.mock.calls.map(([command]) =>
      typeof command === 'object' && command !== null && 'kind' in command
        ? command.kind
        : undefined,
    );
    expect(kinds).toEqual(['createAnnotation', 'createAnnotation']);
  });

  it('stop unsubscribes from events', async () => {
    const { events, push, recorder } = harness();
    recorder.start();
    recorder.stop();
    events.emit({ type: 'annotation.created', annotation: ann() });
    await Promise.resolve();
    await Promise.resolve();
    expect(push).not.toHaveBeenCalled();
  });
});

const harness = () => {
  const events = new InMemoryAnnotationEventEmitter();
  const push = vi.fn<(command: Command) => void>();
  const recorder = new HistoryRecorder(
    events,
    { push },
    { documentForAnnotation: async () => ({ url: 'https://example.com', title: 'Example' }) },
  );
  return { events, push, recorder };
};

const ann = (overrides: Partial<Annotation> = {}): Annotation => ({
  id: annotationId('ann_1'),
  documentId: documentId('doc_1'),
  kind: 'highlight',
  color: 'yellow',
  selectedText: 'text',
  note: '',
  tags: [],
  favorite: false,
  anchors: [{ kind: 'text-quote', exact: 'text', prefix: '', suffix: '' }],
  createdAt: iso8601('2026-05-07T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-07T00:00:00.000Z'),
  revision: 1,
  deletedAt: null,
  ...overrides,
});
