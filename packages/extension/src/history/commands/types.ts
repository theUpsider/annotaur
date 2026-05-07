// @requirement FR-123 FR-124 FR-128 FR-129 FR-127 NFR-039

import type {
  Annotation,
  AnnotationColor,
  AnnotationMutationOrigin,
  AnnotationPatch,
  HistoryCommandKind,
  HistoryCommandSummary,
  HistoryOutcomeReason,
  TagId,
} from '@shared/index.js';

import type { AnnotationsService } from '@/core/annotations/index.js';

export type CommandKind = HistoryCommandKind;
export type CommandId = string;

export interface Command {
  readonly id: CommandId;
  readonly kind: CommandKind;
  readonly createdAt: number;
  readonly description: string;
  apply(ctx: CommandContext, signal?: AbortSignal): Promise<CommandOutcome>;
  revert(ctx: CommandContext, signal?: AbortSignal): Promise<CommandOutcome>;
}

export type CommandContext = {
  readonly annotationsService: AnnotationsService;
};

export type CommandOutcome =
  | { readonly ok: true; readonly affectedIds: readonly string[] }
  | { readonly ok: false; readonly reason: HistoryOutcomeReason; readonly details?: unknown };

export type CommandFailureReason = Extract<CommandOutcome, { readonly ok: false }>['reason'];

export type CommandSummary = HistoryCommandSummary;

export interface CreateAnnotationCommandRequest {
  readonly input: RestoreAnnotationInput;
  readonly created: Annotation;
}

export interface UpdateAnnotationCommandRequest {
  readonly before: Annotation;
  readonly after: Annotation;
  readonly patch: AnnotationPatch;
  readonly description?: string;
}

export interface DeleteAnnotationCommandRequest {
  readonly deleted: Annotation;
}

export interface BulkUpdateColorCommandRequest {
  readonly before: readonly Annotation[];
  readonly after: readonly Annotation[];
  readonly color: AnnotationColor;
}

export interface BulkUpdateTagsCommandRequest {
  readonly before: readonly Annotation[];
  readonly after: readonly Annotation[];
  readonly tagIds: readonly TagId[];
}

export interface BulkDeleteCommandRequest {
  readonly deleted: readonly Annotation[];
}

export interface BulkImportCommandRequest {
  readonly imported: readonly Annotation[];
}

export type RestoreAnnotationInput = {
  readonly url: string;
  readonly title: string;
  readonly selectedText: string;
  readonly anchors: Annotation['anchors'];
  readonly kind?: Annotation['kind'];
  readonly color?: Annotation['color'];
  readonly note?: string;
  readonly tags?: readonly TagId[];
  readonly favorite?: boolean;
};

export type MutationPhase = Extract<AnnotationMutationOrigin, 'undo' | 'redo'>;

export const summarizeCommand = (command: Command): CommandSummary => ({
  id: command.id,
  kind: command.kind,
  description: command.description,
  createdAt: command.createdAt,
});

export const commandSucceeded = (
  outcome: CommandOutcome,
): outcome is Extract<CommandOutcome, { readonly ok: true }> => outcome.ok;

export const commandFailed = (
  outcome: CommandOutcome,
): outcome is Extract<CommandOutcome, { readonly ok: false }> => !outcome.ok;

export const assertNeverOutcomeReason = (reason: never): never => {
  throw new Error(`Unhandled command outcome reason: ${String(reason)}`);
};

export const outcomeReasonLabel = (reason: CommandFailureReason): string => {
  switch (reason) {
    case 'foreign-modification':
      return 'Changed elsewhere';
    case 'not-found':
      return 'Annotation not found';
    case 'storage-error':
      return 'Storage error';
    case 'busy':
      return 'History is busy';
    case 'empty':
      return 'Nothing to replay';
    default:
      return assertNeverOutcomeReason(reason);
  }
};

export const ok = (affectedIds: readonly string[]): CommandOutcome => ({ ok: true, affectedIds });

export const failed = (reason: CommandFailureReason, details?: unknown): CommandOutcome =>
  details === undefined ? { ok: false, reason } : { ok: false, reason, details };

export const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

export const throwIfAborted = (signal: AbortSignal | undefined): void => {
  if (signal?.aborted === true) {
    throw new DOMException('History command aborted', 'AbortError');
  }
};

export const toStorageFailure = (error: unknown): CommandOutcome =>
  isAbortError(error) ? failed('storage-error', 'aborted') : failed('storage-error', error);
