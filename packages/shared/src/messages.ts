// @requirement FR-023 FR-034 FR-043 FR-049 FR-059 FR-063 FR-065 FR-066 FR-132 FR-133

import type {
  Annotation,
  AnnotationColor,
  AnnotationKind,
  AnnotationPatch,
  CreateAnnotationInput,
} from './annotation.js';
import type { DocumentRef } from './document.js';
import type { AnnotationId, DocumentId, Iso8601, TagId } from './ids.js';
import type { SyncEnvelope, Conflict } from './sync.js';
import type { Tag } from './tag.js';

export type ConflictResolution = 'keep-local' | 'keep-remote' | 'merge';
export type ResolutionOutcome =
  | { readonly ok: true; readonly resolvedAt: number }
  | {
      readonly ok: false;
      readonly reason: 'not-found' | 'storage-error' | 'sync-error';
      readonly details?: string;
    };
export type ConflictView = {
  readonly resourceKind: 'annotation' | 'document' | 'tombstone';
  readonly resourceId: string;
  readonly localChecksum: string;
  readonly remoteChecksum: string;
  readonly localETag?: string;
  readonly remoteETag: string;
  readonly detectedAt: number;
  readonly localUpdatedAt: number;
  readonly remoteUpdatedAt: number;
  readonly localSnapshot: unknown;
  readonly remoteSnapshot: unknown;
};
export type ConflictBatchResolutionResult = {
  readonly resolved: readonly string[];
  readonly failed: readonly {
    readonly id: string;
    readonly reason: 'not-found' | 'storage-error' | 'sync-error' | 'merge-not-batchable';
    readonly details?: string;
  }[];
};

export type RecoverySnapshotView = {
  readonly id: string;
  readonly createdAt: number;
  readonly reason: 'pre-push' | 'manual';
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly tags: readonly Tag[];
  readonly sizeBytes: number;
};

export type AnnotationMutationOrigin = 'user' | 'sync' | 'undo' | 'redo';

export type HistoryCommandKind =
  | 'createAnnotation'
  | 'updateAnnotation'
  | 'deleteAnnotation'
  | 'bulkUpdateColor'
  | 'bulkUpdateTags'
  | 'bulkUpdateFavorite'
  | 'bulkDelete'
  | 'bulkImport';

export type HistoryOutcomeReason =
  | 'foreign-modification'
  | 'not-found'
  | 'storage-error'
  | 'busy'
  | 'empty';

export interface HistoryCommandSummary {
  readonly id: string;
  readonly kind: HistoryCommandKind;
  readonly description: string;
  readonly createdAt: number;
}

export interface HistorySnapshot {
  readonly undo: readonly HistoryCommandSummary[];
  readonly redo: readonly HistoryCommandSummary[];
}

export interface HistoryStateSnapshot {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoDescription?: string;
  readonly redoDescription?: string;
  readonly depth: number;
  readonly redoDepth: number;
}

interface RequestBase<Type extends string> {
  readonly type: Type;
  readonly requestId: string;
}

interface ResponseBase<Type extends string> {
  readonly type: Type;
  readonly requestId: string;
}

export type BackgroundRequest =
  | (RequestBase<'annotations.list'> & {
      readonly documentId?: DocumentId;
      readonly url?: string;
      readonly allDocuments?: boolean;
      readonly includeDeleted?: boolean;
    })
  | (RequestBase<'annotations.create'> & {
      readonly input: Omit<CreateAnnotationInput, 'documentId'> & {
        readonly documentId?: DocumentId;
        readonly url?: string;
        readonly title?: string;
      };
    })
  | (RequestBase<'annotations.update'> & {
      readonly id: AnnotationId;
      readonly patch: AnnotationPatch;
    })
  | (RequestBase<'annotations.delete'> & { readonly id: AnnotationId })
  | (RequestBase<'annotations.bulkDelete'> & { readonly ids: readonly AnnotationId[] })
  | (RequestBase<'annotations.restore'> & { readonly id: AnnotationId })
  | (RequestBase<'annotations.bulkSetColor'> & {
      readonly ids: readonly AnnotationId[];
      readonly color: AnnotationColor;
    })
  | (RequestBase<'annotations.bulkSetTags'> & {
      readonly ids: readonly AnnotationId[];
      readonly tagIds: readonly TagId[];
    })
  | (RequestBase<'annotations.setFavorite'> & {
      readonly id: AnnotationId;
      readonly value: boolean;
    })
  | (RequestBase<'annotations.bulkSetFavorite'> & {
      readonly ids: readonly AnnotationId[];
      readonly value: boolean;
    })
  | (RequestBase<'annotations.export'> & {
      readonly ids: readonly AnnotationId[];
      readonly format: 'json' | 'markdown';
    })
  | (RequestBase<'annotation.activate'> & { readonly id: AnnotationId })
  | (RequestBase<'annotations.search'> & {
      readonly query: string;
      readonly filters?: {
        readonly documentId?: DocumentId;
        readonly tagIds?: readonly TagId[];
        readonly color?: AnnotationColor;
        readonly kind?: AnnotationKind;
        readonly limit?: number;
      };
    })
  | (RequestBase<'annotations.setTags'> & {
      readonly id: AnnotationId;
      readonly tagIds: readonly TagId[];
    })
  | (RequestBase<'annotations.bulkImport'> & { readonly annotations: readonly Annotation[] })
  | RequestBase<'sidepanel.toggle'>
  | RequestBase<'sidepanel.openWithFocus'>
  | RequestBase<'selection.probe'>
  | RequestBase<'selection.annotate'>
  | (RequestBase<'webdav.test'> & {
      readonly credentials: {
        readonly url: string;
        readonly username: string;
        readonly password: string;
      };
    })
  | RequestBase<'data.clearAll'>
  | RequestBase<'tags.list'>
  | (RequestBase<'tags.upsert'> & {
      readonly tag: Omit<Tag, 'id' | 'createdAt'> & { readonly id?: TagId };
    })
  | RequestBase<'documents.list'>
  | (RequestBase<'documents.upsert'> & {
      readonly ref: Omit<DocumentRef, 'id' | 'createdAt' | 'updatedAt'>;
    })
  | RequestBase<'meta.get'>
  | (RequestBase<'events.emit'> & { readonly event: BackgroundEvent })
  | RequestBase<'sync.export'>
  | (RequestBase<'sync.import'> & { readonly envelope: SyncEnvelope })
  | RequestBase<'sync.now'>
  | (RequestBase<'sync.runNow'> & { readonly reason?: string })
  | RequestBase<'conflicts.list'>
  | (RequestBase<'conflicts.resolve'> & {
      readonly id: string;
      readonly resolution: ConflictResolution;
      readonly mergedPayload?: unknown;
    })
  | (RequestBase<'conflicts.resolveBatch'> & {
      readonly ids: readonly string[];
      readonly resolution: ConflictResolution;
    })
  | (RequestBase<'recovery.snapshotNow'> & { readonly reason: 'manual' })
  | RequestBase<'recovery.list'>
  | (RequestBase<'recovery.delete'> & { readonly id: string })
  | (RequestBase<'recovery.restore'> & {
      readonly id: string;
      readonly mode: 'merge' | 'replace';
    })
  | RequestBase<'history.undo'>
  | RequestBase<'history.redo'>
  | RequestBase<'history.clear'>
  | RequestBase<'history.getState'>
  | RequestBase<'ping'>;

export type BackgroundResponse =
  | (ResponseBase<'annotations.list'> & { readonly annotations: readonly Annotation[] })
  | (ResponseBase<'annotations.create'> & { readonly annotation: Annotation })
  | (ResponseBase<'annotations.update'> & { readonly annotation: Annotation })
  | (ResponseBase<'annotations.delete'> & { readonly annotation: Annotation })
  | (ResponseBase<'annotations.bulkDelete'> & { readonly annotations: readonly Annotation[] })
  | (ResponseBase<'annotations.restore'> & { readonly annotation: Annotation })
  | (ResponseBase<'annotations.bulkSetColor'> & { readonly annotations: readonly Annotation[] })
  | (ResponseBase<'annotations.bulkSetTags'> & { readonly annotations: readonly Annotation[] })
  | (ResponseBase<'annotations.setFavorite'> & { readonly annotation: Annotation })
  | (ResponseBase<'annotations.bulkSetFavorite'> & {
      readonly annotations: readonly Annotation[];
    })
  | (ResponseBase<'annotations.export'> & {
      readonly content: string;
      readonly mimeType: 'application/json' | 'text/markdown';
    })
  | (ResponseBase<'annotation.activate'> & { readonly ok: true })
  | (ResponseBase<'annotations.search'> & { readonly results: readonly Annotation[] })
  | (ResponseBase<'annotations.setTags'> & { readonly annotation: Annotation })
  | (ResponseBase<'annotations.bulkImport'> & { readonly imported: number })
  | (ResponseBase<'sidepanel.toggle'> & { readonly open: boolean })
  | (ResponseBase<'sidepanel.openWithFocus'> & { readonly open: true })
  | (ResponseBase<'selection.probe'> & {
      readonly hasSelection: boolean;
      readonly snippet?: string;
    })
  | (ResponseBase<'selection.annotate'> & {
      readonly ok: boolean;
      readonly annotation?: Annotation;
    })
  | (ResponseBase<'webdav.test'> & {
      readonly ok: boolean;
      readonly latencyMs: number;
      readonly error?: string;
    })
  | (ResponseBase<'data.clearAll'> & {
      readonly deleted: {
        readonly annotations: number;
        readonly documents: number;
        readonly settings: number;
      };
    })
  | (ResponseBase<'tags.list'> & { readonly tags: readonly Tag[] })
  | (ResponseBase<'tags.upsert'> & { readonly tag: Tag })
  | (ResponseBase<'documents.list'> & { readonly documents: readonly DocumentRef[] })
  | (ResponseBase<'documents.upsert'> & { readonly document: DocumentRef })
  | (ResponseBase<'meta.get'> & {
      readonly syncIntervalMinutes: number;
      readonly defaultColor: AnnotationColor;
      readonly schemaVersion: number;
      readonly lastSyncedAt: Iso8601 | null;
    })
  | (ResponseBase<'events.emit'> & { readonly ok: true })
  | (ResponseBase<'sync.export'> & { readonly envelope: SyncEnvelope })
  | (ResponseBase<'sync.import'> & {
      readonly imported: number;
      readonly conflicts: readonly Conflict<Annotation>[];
    })
  | (ResponseBase<'sync.now'> & { readonly ok: true; readonly lastSyncedAt: Iso8601 })
  | (ResponseBase<'sync.runNow'> & {
      readonly result: {
        readonly pushed: number;
        readonly pulled: number;
        readonly deletedRemote: number;
        readonly deletedLocal: number;
        readonly conflicts: readonly unknown[];
        readonly errors: readonly {
          readonly resourceId: string;
          readonly code: string;
          readonly message: string;
        }[];
      };
    })
  | (ResponseBase<'conflicts.list'> & { readonly conflicts: readonly ConflictView[] })
  | (ResponseBase<'conflicts.resolve'> & { readonly outcome: ResolutionOutcome })
  | (ResponseBase<'conflicts.resolveBatch'> & {
      readonly result: ConflictBatchResolutionResult;
    })
  | (ResponseBase<'recovery.snapshotNow'> & { readonly snapshot: RecoverySnapshotView })
  | (ResponseBase<'recovery.list'> & { readonly snapshots: readonly RecoverySnapshotView[] })
  | (ResponseBase<'recovery.delete'> & { readonly ok: boolean })
  | (ResponseBase<'recovery.restore'> & { readonly restored: number })
  | (ResponseBase<'history.undo'> & {
      readonly ok: boolean;
      readonly reason?: HistoryOutcomeReason;
      readonly description?: string;
    })
  | (ResponseBase<'history.redo'> & {
      readonly ok: boolean;
      readonly reason?: HistoryOutcomeReason;
      readonly description?: string;
    })
  | (ResponseBase<'history.clear'> & { readonly ok: true })
  | (ResponseBase<'history.getState'> & { readonly snapshot: HistoryStateSnapshot })
  | (ResponseBase<'ping'> & { readonly ok: true; readonly version: string });

export type ResponseFor<T extends BackgroundRequest['type']> = Extract<
  BackgroundResponse,
  { readonly type: T }
>;

interface EventBase<Type extends string> {
  readonly type: Type;
}

export type BackgroundEvent =
  | (EventBase<'annotation.created'> & {
      readonly annotation: Annotation;
      readonly origin?: AnnotationMutationOrigin;
      readonly sequence?: number;
    })
  | (EventBase<'annotation.updated'> & {
      readonly annotation: Annotation;
      readonly origin?: AnnotationMutationOrigin;
      readonly sequence?: number;
    })
  | (EventBase<'annotation.deleted'> & {
      readonly id: AnnotationId;
      readonly documentId: DocumentId;
      readonly annotation?: Annotation;
      readonly origin?: AnnotationMutationOrigin;
      readonly sequence?: number;
    })
  | (EventBase<'annotation.bulkImported'> & {
      readonly annotations: readonly Annotation[];
      readonly origin?: AnnotationMutationOrigin;
      readonly sequence?: number;
    })
  | (EventBase<'annotation.bulkUpdated'> & {
      readonly annotations: readonly Annotation[];
      readonly origin?: AnnotationMutationOrigin;
      readonly change: {
        readonly color?: AnnotationColor;
        readonly tags?: readonly TagId[];
        readonly favorite?: boolean;
      };
      readonly sequence?: number;
    })
  | (EventBase<'annotation.bulkDeleted'> & {
      readonly annotations: readonly Annotation[];
      readonly origin?: AnnotationMutationOrigin;
      readonly sequence?: number;
    })
  | (EventBase<'documents.changed'> & {
      readonly documents: readonly DocumentRef[];
      readonly sequence?: number;
    })
  | (EventBase<'highlight.activated'> & {
      readonly id: AnnotationId;
      readonly clientX: number;
      readonly clientY: number;
      readonly targetRect: {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
      };
    })
  | (EventBase<'command.create-annotation'> & {
      readonly source: 'shortcut' | 'context-menu';
      readonly tabId?: number;
    })
  | (EventBase<'command.undo'> & { readonly tabId?: number })
  | (EventBase<'command.redo'> & { readonly tabId?: number })
  | (EventBase<'command.toggle-sidepanel'> & { readonly tabId?: number })
  | EventBase<'sync.tick'>
  | (EventBase<'sync.status'> & {
      readonly state: 'idle' | 'syncing' | 'error';
      readonly error?: string;
      readonly lastSyncedAt?: Iso8601;
      readonly sequence?: number;
    })
  | (EventBase<'sync.statusChanged'> & {
      readonly state: 'idle' | 'syncing' | 'error';
      readonly error?: string;
      readonly lastSyncedAt?: Iso8601;
      readonly sequence?: number;
    })
  | (EventBase<'conflicts.changed'> & { readonly count: number })
  | (EventBase<'recovery.changed'> & { readonly count: number })
  | (EventBase<'history.changed'> & { readonly snapshot: HistoryStateSnapshot });

export const defineRequest = <Request extends BackgroundRequest>(request: Request): Request =>
  request;
export const defineEvent = <Event extends BackgroundEvent>(event: Event): Event => event;
