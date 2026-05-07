import { describe, expect, it } from 'vitest';

import {
  commandFailed,
  commandSucceeded,
  failed,
  isAbortError,
  outcomeReasonLabel,
  ok,
  summarizeCommand,
  throwIfAborted,
  toStorageFailure,
  type Command,
  type CommandFailureReason,
} from './types.js';

describe('history command types', () => {
  it('narrows successful outcomes by the ok discriminator', () => {
    /** @requirement FR-123 */
    const outcome = ok(['ann_1']);
    if (outcome.ok) expect(outcome.affectedIds).toEqual(['ann_1']);
  });

  it('narrows failed outcomes by reason and exhaustively labels each reason', () => {
    /** @requirement NFR-039 */
    const reasons: readonly CommandFailureReason[] = [
      'foreign-modification',
      'not-found',
      'storage-error',
      'busy',
      'empty',
    ];
    expect(reasons.map(outcomeReasonLabel)).toEqual([
      'Changed elsewhere',
      'Annotation not found',
      'Storage error',
      'History is busy',
      'Nothing to replay',
    ]);
    expect(failed('busy')).toEqual({ ok: false, reason: 'busy' });
  });

  it('summarizes commands without exposing behavior', () => {
    const command: Command = {
      id: 'cmd_1',
      kind: 'deleteAnnotation',
      createdAt: 123,
      description: 'Delete annotation',
      apply: async () => ok(['ann_1']),
      revert: async () => ok(['ann_1']),
    };
    expect(summarizeCommand(command)).toEqual({
      id: 'cmd_1',
      kind: 'deleteAnnotation',
      createdAt: 123,
      description: 'Delete annotation',
    });
  });

  it('exposes outcome predicate helpers', () => {
    expect(commandSucceeded(ok(['ann_1']))).toBe(true);
    expect(commandFailed(failed('empty'))).toBe(true);
  });

  it('detects abort errors and converts failures to storage outcomes', () => {
    const abort = new DOMException('stop', 'AbortError');
    expect(isAbortError(abort)).toBe(true);
    expect(toStorageFailure(abort)).toEqual({
      ok: false,
      reason: 'storage-error',
      details: 'aborted',
    });
    const error = new Error('disk');
    expect(toStorageFailure(error)).toEqual({ ok: false, reason: 'storage-error', details: error });
  });

  it('throws DOM abort exceptions for aborted signals only', () => {
    const controller = new AbortController();
    expect(() => throwIfAborted(controller.signal)).not.toThrow();
    controller.abort();
    expect(() => throwIfAborted(controller.signal)).toThrow(DOMException);
  });
});
