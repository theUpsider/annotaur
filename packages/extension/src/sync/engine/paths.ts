// @requirement FR-034 FR-051 FR-052 FR-053 FR-056

export type RemoteResourceKind = 'annotation' | 'document' | 'tombstone';

export type ParsedRemotePath = {
  readonly kind: RemoteResourceKind;
  readonly id: string;
};

const ROOT = 'annotaur';
const ANNOTATIONS = 'annotations';
const DOCUMENTS = 'documents';
const TOMBSTONES = 'tombstones';
const JSON_SUFFIX = '.json';

export const rootPath = (): string => `${ROOT}/`;

export const annotationsCollectionPath = (): string => `${ROOT}/${ANNOTATIONS}/`;

export const documentsCollectionPath = (): string => `${ROOT}/${DOCUMENTS}/`;

export const tombstonesCollectionPath = (): string => `${ROOT}/${TOMBSTONES}/`;

export const manifestPath = (): string => `${ROOT}/manifest.json`;

export const annotationPath = (id: string): string =>
  `${ROOT}/${ANNOTATIONS}/${safeId(id)}${JSON_SUFFIX}`;

export const documentPath = (id: string): string =>
  `${ROOT}/${DOCUMENTS}/${safeId(id)}${JSON_SUFFIX}`;

export const tombstonePath = (id: string): string =>
  `${ROOT}/${TOMBSTONES}/${safeId(id)}${JSON_SUFFIX}`;

export const pathForKind = (kind: RemoteResourceKind, id: string): string => {
  switch (kind) {
    case 'annotation':
      return annotationPath(id);
    case 'document':
      return documentPath(id);
    case 'tombstone':
      return tombstonePath(id);
  }
};

export const parseRemotePath = (path: string): ParsedRemotePath | null => {
  const normalized = normalizeRemotePath(path);
  const parts = normalized.split('/');
  if (parts.length !== 3 || parts[0] !== ROOT) {
    return null;
  }
  const collection = parts[1];
  const filename = parts[2];
  if (collection === undefined || filename === undefined) return null;
  if (!filename.endsWith(JSON_SUFFIX)) {
    return null;
  }
  const id = filename.slice(0, -JSON_SUFFIX.length);
  if (!isSafeId(id)) {
    return null;
  }
  if (collection === ANNOTATIONS) {
    return { kind: 'annotation', id };
  }
  if (collection === DOCUMENTS) {
    return { kind: 'document', id };
  }
  if (collection === TOMBSTONES) {
    return { kind: 'tombstone', id };
  }
  return null;
};

const normalizeRemotePath = (path: string): string => path.replace(/^\/+|\/+$/gu, '');

const safeId = (id: string): string => {
  if (!isSafeId(id)) {
    throw new Error(`Remote resource id is unsafe: ${id}`);
  }
  return id;
};

const isSafeId = (id: string): boolean =>
  id.length > 0 &&
  id !== '.' &&
  id !== '..' &&
  !id.includes('/') &&
  !id.includes('\\') &&
  !id.includes('%2f') &&
  !id.includes('%2F') &&
  !id.includes('..');
