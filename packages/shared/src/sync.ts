// @requirement FR-029 FR-032 FR-033 FR-034 FR-037 FR-088 FR-094 FR-095 FR-175 FR-180

import { isValidAnchorBundle } from './anchor.js';
import { isAnnotationColor, isAnnotationKind, type Annotation } from './annotation.js';
import { type DocumentRef } from './document.js';
import { SyncEnvelopeSchemaError } from './errors.js';
import {
  compareIso,
  isAnnotationId,
  isDocumentId,
  isIso8601,
  isTagId,
  type Iso8601,
} from './ids.js';
import { isValidTagName, type Tag } from './tag.js';

export interface SyncEnvelope {
  readonly schemaVersion: 1;
  readonly exportedAt: Iso8601;
  readonly device: { readonly id: string; readonly label: string };
  readonly documents: readonly DocumentRef[];
  readonly annotations: readonly Annotation[];
  readonly tags: readonly Tag[];
}

export type Conflict<
  T extends { readonly id: string; readonly revision: number; readonly updatedAt: Iso8601 },
> = {
  readonly kind: 'remote-newer' | 'local-newer' | 'concurrent';
  readonly local: T;
  readonly remote: T;
};

export const detectConflict = <
  T extends { readonly id: string; readonly revision: number; readonly updatedAt: Iso8601 },
>(
  local: T,
  remote: T,
): Conflict<T> | null => {
  if (local.revision === remote.revision) {
    return compareIso(local.updatedAt, remote.updatedAt) === 0
      ? null
      : { kind: 'concurrent', local, remote };
  }

  return remote.revision > local.revision
    ? { kind: 'remote-newer', local, remote }
    : { kind: 'local-newer', local, remote };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isString = (value: unknown): value is string => typeof value === 'string';

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1;

const isReadonlyArrayOf = <T>(
  value: unknown,
  guard: (item: unknown) => item is T,
): value is readonly T[] => Array.isArray(value) && value.every(guard);

const isDevice = (value: unknown): value is SyncEnvelope['device'] =>
  isRecord(value) && isString(value.id) && value.id.length > 0 && isString(value.label);

const isDocumentRef = (value: unknown): value is DocumentRef =>
  isRecord(value) &&
  isDocumentId(value.id) &&
  isString(value.url) &&
  value.url.length > 0 &&
  isString(value.canonicalUrl) &&
  value.canonicalUrl.length > 0 &&
  isString(value.title) &&
  isIso8601(value.createdAt) &&
  isIso8601(value.updatedAt);

const isTag = (value: unknown): value is Tag =>
  isRecord(value) &&
  isTagId(value.id) &&
  isString(value.name) &&
  isValidTagName(value.name) &&
  (value.color === undefined || isAnnotationColor(value.color)) &&
  isIso8601(value.createdAt);

const isAnnotation = (value: unknown): value is Annotation =>
  isRecord(value) &&
  isAnnotationId(value.id) &&
  isDocumentId(value.documentId) &&
  isAnnotationKind(value.kind) &&
  isAnnotationColor(value.color) &&
  isString(value.selectedText) &&
  isString(value.note) &&
  isReadonlyArrayOf(value.tags, isTagId) &&
  isValidAnchorBundle(value.anchors) &&
  isIso8601(value.createdAt) &&
  isIso8601(value.updatedAt) &&
  isPositiveInteger(value.revision) &&
  (value.deletedAt === null || isIso8601(value.deletedAt));

const validateEnvelope = (raw: unknown): raw is SyncEnvelope =>
  isRecord(raw) &&
  raw.schemaVersion === 1 &&
  isIso8601(raw.exportedAt) &&
  isDevice(raw.device) &&
  isReadonlyArrayOf(raw.documents, isDocumentRef) &&
  isReadonlyArrayOf(raw.annotations, isAnnotation) &&
  isReadonlyArrayOf(raw.tags, isTag);

export const parseSyncEnvelope = (raw: unknown): SyncEnvelope => {
  if (!validateEnvelope(raw)) {
    throw new SyncEnvelopeSchemaError(
      'SYNC_ENVELOPE_SCHEMA_INVALID',
      'Invalid sync envelope schema',
    );
  }

  return raw;
};
