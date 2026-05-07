// @requirement FR-034 FR-053 FR-061

import type { RemoteResourceKind } from '../paths.js';
import { bytesToString, stringToBytes, type DecodeResult } from './wire-format.js';

export type ManifestResource = {
  readonly kind: RemoteResourceKind;
  readonly etag: string;
  readonly lastModified: number;
  readonly deleted?: boolean;
};

export type ManifestResources = Readonly<Record<string, ManifestResource>>;

export type Manifest = {
  readonly version: 1;
  readonly generatedAt: number;
  readonly resources: ManifestResources;
};

export type ManifestPayload = {
  readonly json: string;
  readonly bytes: ArrayBuffer;
};

export const emptyManifest = (generatedAt = Date.now()): Manifest => ({
  version: 1,
  generatedAt,
  resources: {},
});

export const serializeManifest = (state: Manifest): ManifestPayload => {
  const json = JSON.stringify(state);
  return { json, bytes: stringToBytes(json) };
};

export const deserializeManifest = (bytes: ArrayBuffer): DecodeResult<Manifest> => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytesToString(bytes));
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${errorMessage(error)}` };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Manifest must be an object' };
  }
  if (parsed.version !== 1) {
    return {
      ok: false,
      error: `Unsupported manifest version at version: ${String(parsed.version)}`,
    };
  }
  if (typeof parsed.generatedAt !== 'number' || !Number.isFinite(parsed.generatedAt)) {
    return { ok: false, error: 'Invalid field generatedAt: must be a finite number' };
  }
  if (!isPlainRecord(parsed.resources)) {
    return { ok: false, error: 'Invalid field resources: must be an object' };
  }
  const resources: Record<string, ManifestResource> = {};
  for (const [id, resource] of Object.entries(parsed.resources)) {
    const validated = validateResource(resource, `resources.${id}`);
    if (!validated.ok) {
      return validated;
    }
    resources[id] = validated.value;
  }
  return { ok: true, value: { version: 1, generatedAt: parsed.generatedAt, resources } };
};

const validateResource = (value: unknown, path: string): DecodeResult<ManifestResource> => {
  if (!isRecord(value)) {
    return invalid(path, 'must be an object');
  }
  if (!isKind(value.kind)) {
    return invalid(`${path}.kind`, 'must be annotation, document, or tombstone');
  }
  if (typeof value.etag !== 'string' || value.etag.length === 0) {
    return invalid(`${path}.etag`, 'must be a non-empty string');
  }
  if (typeof value.lastModified !== 'number' || !Number.isFinite(value.lastModified)) {
    return invalid(`${path}.lastModified`, 'must be a finite number');
  }
  if (value.deleted !== undefined && typeof value.deleted !== 'boolean') {
    return invalid(`${path}.deleted`, 'must be a boolean');
  }
  return {
    ok: true,
    value: {
      kind: value.kind,
      etag: value.etag,
      lastModified: value.lastModified,
      ...(value.deleted === undefined ? {} : { deleted: value.deleted }),
    },
  };
};

const invalid = (path: string, reason: string): DecodeResult<never> => ({
  ok: false,
  error: `Invalid field ${path}: ${reason}`,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) && !Array.isArray(value);

const isKind = (value: unknown): value is RemoteResourceKind =>
  value === 'annotation' || value === 'document' || value === 'tombstone';

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
