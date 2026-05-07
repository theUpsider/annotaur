import type {
  Annotation,
  AnnotationColor,
  AnnotationId,
  AnnotationKind,
  DocumentId,
  DocumentRef,
  Iso8601,
  Tag,
  TagId,
} from '@shared/index.js';
import type { DBSchema } from 'idb';

export const DB_NAME = 'annotaur';
export const DB_VERSION = 3;

export const STORES = {
  annotations: 'annotations',
  documents: 'documents',
  tags: 'tags',
  meta: 'meta',
  syncMetadata: 'syncMetadata',
  recoverySnapshots: 'recoverySnapshots',
} as const;

export type StoredSyncResourceKind = 'annotation' | 'document' | 'tombstone';

export type StoredSyncResourceState = {
  readonly id: string;
  readonly kind: StoredSyncResourceKind;
  readonly remoteEtag?: string;
  readonly remotePath: string;
  readonly localUpdatedAt: number;
  readonly lastPushedAt?: number;
  readonly lastPulledAt?: number;
  readonly dirty: boolean;
  readonly remoteDeleted?: boolean;
  readonly conflict?: {
    readonly remoteEtag: string;
    readonly remoteUpdatedAt: number;
    readonly detectedAt: number;
    readonly remoteSnapshot?: unknown;
  };
};

export type StoredAnnotation = Omit<Annotation, 'favorite'> & {
  readonly favorite?: boolean;
  readonly isActive: 0 | 1;
};

export interface StoredRecoverySnapshot {
  readonly id: string;
  readonly createdAt: number;
  readonly reason: 'pre-push' | 'manual';
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly tags: readonly Tag[];
  readonly sizeBytes: number;
}

export type MetaRecord =
  | { readonly key: 'schemaVersion'; readonly value: number }
  | { readonly key: 'deviceId'; readonly value: string }
  | { readonly key: 'lastSyncedAt'; readonly value: Iso8601 | null }
  | { readonly key: string; readonly value: unknown };

export interface AnnotaurDbSchema extends DBSchema {
  annotations: {
    key: AnnotationId;
    value: StoredAnnotation;
    indexes: {
      by_document: DocumentId;
      by_document_active: [DocumentId, 0 | 1];
      by_updatedAt: Iso8601;
      by_tag: TagId;
      by_color: AnnotationColor;
      by_kind: AnnotationKind;
    };
  };
  documents: {
    key: DocumentId;
    value: DocumentRef;
    indexes: {
      by_canonicalUrl: string;
      by_updatedAt: Iso8601;
    };
  };
  tags: {
    key: TagId;
    value: Tag;
    indexes: {
      by_name: string;
    };
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
  syncMetadata: {
    key: string;
    value: StoredSyncResourceState;
  };
  recoverySnapshots: {
    key: string;
    value: StoredRecoverySnapshot;
    indexes: {
      by_createdAt: number;
    };
  };
}

export const toStored = (annotation: Annotation): StoredAnnotation => ({
  ...annotation,
  isActive: annotation.deletedAt === null ? 1 : 0,
});

export const fromStored = (stored: StoredAnnotation): Annotation => {
  const { isActive: _isActive, favorite, ...annotation } = stored;
  return { ...annotation, favorite: favorite ?? false };
};
