// @requirement FR-123 FR-124 FR-129 FR-125 NFR-039

import {
  annotationId,
  type Annotation,
  type AnnotationId,
  type AnnotationPatch,
} from '@shared/index.js';

import type {
  BulkDeleteCommandRequest,
  BulkImportCommandRequest,
  BulkUpdateColorCommandRequest,
  BulkUpdateTagsCommandRequest,
  Command,
  CommandContext,
  CommandId,
  CommandKind,
  CommandOutcome,
  CreateAnnotationCommandRequest,
  DeleteAnnotationCommandRequest,
  MutationPhase,
  UpdateAnnotationCommandRequest,
} from './types.js';
import { failed, ok, throwIfAborted, toStorageFailure } from './types.js';

type SnapshotMap = ReadonlyMap<AnnotationId, Annotation>;

let sequence = 0;

export const createCreateAnnotationCommand = (request: CreateAnnotationCommandRequest): Command => {
  const created = cloneAnnotation(request.created);
  return command('createAnnotation', `Create annotation`, {
    apply: async (ctx, signal) => {
      throwIfAborted(signal);
      try {
        const live = await ctx.annotationsService.get(created.id);
        if (live !== null && live.deletedAt === null) return ok([created.id]);
        const recreated = await ctx.annotationsService.restoreSnapshot(created, { origin: 'redo' });
        return ok([recreated.id]);
      } catch (error) {
        return toStorageFailure(error);
      }
    },
    revert: async (ctx, signal) => deleteIfUnchanged(ctx, created, 'undo', signal),
  });
};

export const createUpdateAnnotationCommand = (request: UpdateAnnotationCommandRequest): Command => {
  const before = cloneAnnotation(request.before);
  const after = cloneAnnotation(request.after);
  const afterPatch = patchFromSnapshots(before, after, request.patch);
  const beforePatch = patchFromSnapshots(after, before, request.patch);
  return command('updateAnnotation', request.description ?? `Edit annotation`, {
    apply: async (ctx, signal) =>
      updateIfUnchanged(ctx, after.id, before, afterPatch, 'redo', signal),
    revert: async (ctx, signal) =>
      updateIfUnchanged(ctx, before.id, after, beforePatch, 'undo', signal),
  });
};

export const createDeleteAnnotationCommand = (request: DeleteAnnotationCommandRequest): Command => {
  const deleted = cloneAnnotation(request.deleted);
  const restored = { ...deleted, deletedAt: null };
  return command('deleteAnnotation', `Delete annotation`, {
    apply: async (ctx, signal) => deleteIfUnchanged(ctx, restored, 'redo', signal),
    revert: async (ctx, signal) =>
      restoreSnapshotIfUnchanged(ctx, deleted, restored, 'undo', signal),
  });
};

export const createBulkUpdateColorCommand = (request: BulkUpdateColorCommandRequest): Command => {
  const before = cloneAnnotations(request.before);
  const after = cloneAnnotations(request.after);
  const afterById = mapById(after);
  const beforeById = mapById(before);
  return command('bulkUpdateColor', `Change color for ${plural(before.length, 'annotation')}`, {
    apply: async (ctx, signal) => {
      const drift = await firstDrift(ctx, beforeById, signal);
      if (drift !== undefined) return drift;
      return runBulk(ctx, after, 'redo', signal, (id) => ({
        color: afterById.get(id)?.color ?? request.color,
      }));
    },
    revert: async (ctx, signal) => {
      const drift = await firstDrift(ctx, afterById, signal);
      if (drift !== undefined) return drift;
      return runBulk(ctx, before, 'undo', signal, (id) => ({
        color: beforeById.get(id)?.color ?? 'yellow',
      }));
    },
  });
};

export const createBulkUpdateTagsCommand = (request: BulkUpdateTagsCommandRequest): Command => {
  const before = cloneAnnotations(request.before);
  const after = cloneAnnotations(request.after);
  const afterById = mapById(after);
  const beforeById = mapById(before);
  return command('bulkUpdateTags', `Change tags for ${plural(before.length, 'annotation')}`, {
    apply: async (ctx, signal) => {
      const drift = await firstDrift(ctx, beforeById, signal);
      if (drift !== undefined) return drift;
      return runBulk(ctx, after, 'redo', signal, (id) => ({
        tags: afterById.get(id)?.tags ?? request.tagIds,
      }));
    },
    revert: async (ctx, signal) => {
      const drift = await firstDrift(ctx, afterById, signal);
      if (drift !== undefined) return drift;
      return runBulk(ctx, before, 'undo', signal, (id) => ({
        tags: beforeById.get(id)?.tags ?? [],
      }));
    },
  });
};

export const createBulkDeleteCommand = (request: BulkDeleteCommandRequest): Command => {
  const deleted = cloneAnnotations(request.deleted);
  const restored = deleted.map((item) => ({ ...item, deletedAt: null }));
  return command('bulkDelete', `Delete ${plural(deleted.length, 'annotation')}`, {
    apply: async (ctx, signal) => {
      const drift = await firstDrift(ctx, mapById(restored), signal);
      if (drift !== undefined) return drift;
      return runDeletes(ctx, restored, 'redo', signal);
    },
    revert: async (ctx, signal) => {
      const drift = await firstDrift(ctx, mapById(deleted), signal);
      if (drift !== undefined) return drift;
      return runRestores(ctx, restored, 'undo', signal);
    },
  });
};

export const createBulkImportCommand = (request: BulkImportCommandRequest): Command => {
  const imported = cloneAnnotations(request.imported);
  return command('bulkImport', `Import ${plural(imported.length, 'annotation')}`, {
    apply: async (ctx, signal) => {
      throwIfAborted(signal);
      try {
        await ctx.annotationsService.bulkImport(imported, { origin: 'redo' });
        return ok(imported.map((item) => item.id));
      } catch (error) {
        return toStorageFailure(error);
      }
    },
    revert: async (ctx, signal) => runDeletes(ctx, imported, 'undo', signal),
  });
};

const command = (
  kind: CommandKind,
  description: string,
  handlers: Pick<Command, 'apply' | 'revert'>,
): Command => ({
  id: nextCommandId(),
  kind,
  createdAt: Date.now(),
  description,
  apply: handlers.apply,
  revert: handlers.revert,
});

const nextCommandId = (): CommandId =>
  `cmd_${Date.now().toString(36)}_${(sequence += 1).toString(36)}`;

const deleteIfUnchanged = async (
  ctx: CommandContext,
  snapshot: Annotation,
  phase: MutationPhase,
  signal: AbortSignal | undefined,
): Promise<CommandOutcome> => {
  throwIfAborted(signal);
  try {
    const live = await ctx.annotationsService.get(snapshot.id);
    if (live === null) return ok([snapshot.id]);
    if (live.deletedAt !== null) return ok([snapshot.id]);
    if (drifted(live, snapshot)) return failed('foreign-modification', { id: snapshot.id });
    await ctx.annotationsService.softDelete(snapshot.id, { origin: phase });
    return ok([snapshot.id]);
  } catch (error) {
    return toStorageFailure(error);
  }
};

const updateIfUnchanged = async (
  ctx: CommandContext,
  id: AnnotationId,
  expected: Annotation,
  patch: AnnotationPatch,
  phase: MutationPhase,
  signal: AbortSignal | undefined,
): Promise<CommandOutcome> => {
  throwIfAborted(signal);
  try {
    const live = await ctx.annotationsService.get(id);
    if (live === null) return failed('not-found', { id });
    if (drifted(live, expected)) return failed('foreign-modification', { id });
    await ctx.annotationsService.update(id, patch, { origin: phase });
    return ok([id]);
  } catch (error) {
    return toStorageFailure(error);
  }
};

const restoreSnapshotIfUnchanged = async (
  ctx: CommandContext,
  expectedDeleted: Annotation,
  restored: Annotation,
  phase: MutationPhase,
  signal: AbortSignal | undefined,
): Promise<CommandOutcome> => {
  throwIfAborted(signal);
  try {
    const live = await ctx.annotationsService.get(expectedDeleted.id);
    if (live !== null && live.deletedAt === null && !drifted(live, restored))
      return ok([restored.id]);
    if (live !== null && drifted(live, expectedDeleted))
      return failed('foreign-modification', { id: restored.id });
    await ctx.annotationsService.restoreSnapshot(restored, { origin: phase });
    return ok([restored.id]);
  } catch (error) {
    return toStorageFailure(error);
  }
};

const runBulk = async (
  ctx: CommandContext,
  snapshots: readonly Annotation[],
  phase: MutationPhase,
  signal: AbortSignal | undefined,
  patchFor: (id: AnnotationId) => AnnotationPatch,
): Promise<CommandOutcome> => {
  try {
    for (const item of snapshots) {
      throwIfAborted(signal);
      await ctx.annotationsService.update(item.id, patchFor(item.id), { origin: phase });
    }
    return ok(snapshots.map((item) => item.id));
  } catch (error) {
    return toStorageFailure(error);
  }
};

const runDeletes = async (
  ctx: CommandContext,
  snapshots: readonly Annotation[],
  phase: MutationPhase,
  signal: AbortSignal | undefined,
): Promise<CommandOutcome> => {
  try {
    for (const item of snapshots) {
      throwIfAborted(signal);
      const live = await ctx.annotationsService.get(item.id);
      if (live !== null && live.deletedAt === null)
        await ctx.annotationsService.softDelete(item.id, { origin: phase });
    }
    return ok(snapshots.map((item) => item.id));
  } catch (error) {
    return toStorageFailure(error);
  }
};

const runRestores = async (
  ctx: CommandContext,
  snapshots: readonly Annotation[],
  phase: MutationPhase,
  signal: AbortSignal | undefined,
): Promise<CommandOutcome> => {
  try {
    for (const item of snapshots) {
      throwIfAborted(signal);
      await ctx.annotationsService.restoreSnapshot(item, { origin: phase });
    }
    return ok(snapshots.map((item) => item.id));
  } catch (error) {
    return toStorageFailure(error);
  }
};

const firstDrift = async (
  ctx: CommandContext,
  expected: SnapshotMap,
  signal: AbortSignal | undefined,
): Promise<CommandOutcome | undefined> => {
  try {
    for (const [id, snapshot] of expected) {
      throwIfAborted(signal);
      const live = await ctx.annotationsService.get(id);
      if (live === null) return failed('not-found', { id });
      if (drifted(live, snapshot)) return failed('foreign-modification', { id });
    }
    return undefined;
  } catch (error) {
    return toStorageFailure(error);
  }
};

const drifted = (live: Annotation, snapshot: Annotation): boolean =>
  live.updatedAt !== snapshot.updatedAt || live.revision !== snapshot.revision;

const patchFromSnapshots = (
  expected: Annotation,
  target: Annotation,
  requested: AnnotationPatch,
): AnnotationPatch => ({
  ...(requested.kind === undefined ? {} : { kind: target.kind }),
  ...(requested.color === undefined ? {} : { color: target.color }),
  ...(requested.note === undefined ? {} : { note: target.note }),
  ...(requested.tags === undefined ? {} : { tags: target.tags }),
  ...(requested.anchors === undefined ? {} : { anchors: target.anchors }),
  ...(Object.keys(requested).length === 0
    ? {
        kind: target.kind,
        color: target.color,
        note: target.note,
        tags: target.tags,
        anchors: target.anchors,
      }
    : {}),
  ...(expected.id === target.id ? {} : {}),
});

const mapById = (annotations: readonly Annotation[]): SnapshotMap =>
  new Map(annotations.map((item) => [annotationId(item.id), item]));

const cloneAnnotation = (annotation: Annotation): Annotation => ({
  ...annotation,
  tags: [...annotation.tags],
  anchors: [...annotation.anchors] as Annotation['anchors'],
});

const cloneAnnotations = (annotations: readonly Annotation[]): readonly Annotation[] =>
  annotations.map(cloneAnnotation);

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;
