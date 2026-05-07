// @requirement FR-034 FR-052 FR-053

import {
  isAnnotationColor,
  isAnnotationId,
  isAnnotationKind,
  isDocumentId,
  isIso8601,
  type AnchorBundle,
  type Annotation,
  type AnnotationColor,
  type AnnotationId,
  type AnnotationKind,
  type DocumentRef,
  type DocumentId,
  type Iso8601,
  type TagId,
} from '@shared/index.js';
import { isValidAnchorBundle } from '@shared/anchor.js';

export type JsonPayload = {
  readonly json: string;
  readonly bytes: ArrayBuffer;
  readonly contentType: 'application/json';
};

export type DecodeResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: string };

type WireEnvelope<Value> = {
  readonly version: 1;
  readonly kind: 'annotation' | 'document';
  readonly value: Value;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const serializeAnnotation = (annotation: Annotation): JsonPayload =>
  serializeEnvelope({ version: 1, kind: 'annotation', value: annotation });

export const serializeDocument = (document: DocumentRef): JsonPayload =>
  serializeEnvelope({ version: 1, kind: 'document', value: document });

export const deserializeAnnotation = (bytes: ArrayBuffer): DecodeResult<Annotation> => {
  const envelope = parseEnvelope(bytes, 'annotation');
  if (!envelope.ok) {
    return envelope;
  }
  return validateAnnotation(envelope.value.value, 'value');
};

export const deserializeDocument = (bytes: ArrayBuffer): DecodeResult<DocumentRef> => {
  const envelope = parseEnvelope(bytes, 'document');
  if (!envelope.ok) {
    return envelope;
  }
  return validateDocument(envelope.value.value, 'value');
};

export const bytesToString = (bytes: ArrayBuffer): string => decoder.decode(bytes);

export const stringToBytes = (value: string): ArrayBuffer => encoder.encode(value).buffer;

const serializeEnvelope = <Value>(envelope: WireEnvelope<Value>): JsonPayload => {
  const json = JSON.stringify(envelope);
  return { json, bytes: stringToBytes(json), contentType: 'application/json' };
};

const parseEnvelope = (
  bytes: ArrayBuffer,
  expectedKind: 'annotation' | 'document',
): DecodeResult<WireEnvelope<unknown>> => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytesToString(bytes));
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${errorMessage(error)}` };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Envelope must be an object' };
  }
  if (parsed.version !== 1) {
    return {
      ok: false,
      error: `Unsupported envelope version at version: ${String(parsed.version)}`,
    };
  }
  if (parsed.kind !== expectedKind) {
    return { ok: false, error: `Unexpected kind at kind: expected ${expectedKind}` };
  }
  if (!Object.prototype.hasOwnProperty.call(parsed, 'value')) {
    return { ok: false, error: 'Missing required field: value' };
  }
  return {
    ok: true,
    value: { version: 1, kind: expectedKind, value: parsed.value },
  };
};

const validateAnnotation = (value: unknown, path: string): DecodeResult<Annotation> => {
  if (!isRecord(value)) {
    return invalid(path, 'must be an object');
  }
  const checks: readonly [string, boolean, string][] = [
    ['id', isAnnotationId(value.id), 'must be an annotation id'],
    ['documentId', isDocumentId(value.documentId), 'must be a document id'],
    ['kind', isAnnotationKind(value.kind), 'must be an annotation kind'],
    ['color', isAnnotationColor(value.color), 'must be an annotation color'],
    ['selectedText', typeof value.selectedText === 'string', 'must be a string'],
    ['note', typeof value.note === 'string', 'must be a string'],
    ['tags', isStringArray(value.tags), 'must be an array of strings'],
    [
      'favorite',
      value.favorite === undefined || typeof value.favorite === 'boolean',
      'must be a boolean',
    ],
    ['anchors', isValidAnchorBundle(value.anchors), 'must be a valid anchor bundle'],
    ['createdAt', isIso8601(value.createdAt), 'must be ISO-8601'],
    ['updatedAt', isIso8601(value.updatedAt), 'must be ISO-8601'],
    ['revision', isNonNegativeInteger(value.revision), 'must be a non-negative integer'],
    [
      'deletedAt',
      value.deletedAt === null || isIso8601(value.deletedAt),
      'must be null or ISO-8601',
    ],
  ];
  for (const [field, ok, message] of checks) {
    if (!ok) {
      return invalid(`${path}.${field}`, message);
    }
  }
  return {
    ok: true,
    value: {
      id: value.id as AnnotationId,
      documentId: value.documentId as DocumentId,
      kind: value.kind as AnnotationKind,
      color: value.color as AnnotationColor,
      selectedText: value.selectedText as string,
      note: value.note as string,
      tags: value.tags as readonly TagId[],
      favorite: typeof value.favorite === 'boolean' ? value.favorite : false,
      anchors: value.anchors as AnchorBundle,
      createdAt: value.createdAt as Iso8601,
      updatedAt: value.updatedAt as Iso8601,
      revision: value.revision as number,
      deletedAt: value.deletedAt as Iso8601 | null,
    },
  };
};

const validateDocument = (value: unknown, path: string): DecodeResult<DocumentRef> => {
  if (!isRecord(value)) {
    return invalid(path, 'must be an object');
  }
  const checks: readonly [string, boolean, string][] = [
    ['id', isDocumentId(value.id), 'must be a document id'],
    ['url', isNonEmptyString(value.url), 'must be a non-empty string'],
    ['canonicalUrl', isNonEmptyString(value.canonicalUrl), 'must be a non-empty string'],
    ['title', typeof value.title === 'string', 'must be a string'],
    ['createdAt', isIso8601(value.createdAt), 'must be ISO-8601'],
    ['updatedAt', isIso8601(value.updatedAt), 'must be ISO-8601'],
  ];
  for (const [field, ok, message] of checks) {
    if (!ok) {
      return invalid(`${path}.${field}`, message);
    }
  }
  return {
    ok: true,
    value: {
      id: value.id as DocumentId,
      url: value.url as string,
      canonicalUrl: value.canonicalUrl as string,
      title: value.title as string,
      createdAt: value.createdAt as Iso8601,
      updatedAt: value.updatedAt as Iso8601,
    },
  };
};

const invalid = (path: string, reason: string): DecodeResult<never> => ({
  ok: false,
  error: `Invalid field ${path}: ${reason}`,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStringArray = (value: unknown): value is readonly TagId[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
