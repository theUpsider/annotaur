// @requirement FR-032 FR-033

import {
  annotationId,
  documentId,
  isValidAnchorBundle,
  iso8601,
  tagId,
  type Annotation,
  type DocumentRef,
  type Tag,
} from '@shared/index.js';

export interface AnnotaurBackupV1 {
  readonly schema: 'annotaur.backup';
  readonly version: 1;
  readonly exportedAt: number;
  readonly app: { readonly name: 'Annotaur'; readonly version: string };
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly tags: readonly Tag[];
  readonly settings: Record<string, unknown>;
  readonly syncMetadata?: never;
}

export interface BackupContentInput {
  readonly annotations: readonly Annotation[];
  readonly documents: readonly DocumentRef[];
  readonly tags: readonly Tag[];
  readonly settings?: Record<string, unknown>;
}

export interface BuildBackupInput extends BackupContentInput {
  readonly exportedAt?: number;
  readonly appVersion?: string;
}

export type ParseBackupResult =
  | { readonly ok: true; readonly backup: AnnotaurBackupV1 }
  | {
      readonly ok: false;
      readonly reason: 'invalid-json' | 'unknown-schema' | 'unsupported-version' | 'malformed';
      readonly details?: string;
    };

export interface BackupApplyDeps {
  readonly annotationsService: {
    bulkImport(
      annotations: readonly Annotation[],
      options?: { readonly origin?: 'user' | 'sync' | 'undo' | 'redo' },
    ): Promise<{ readonly imported: number }>;
  };
  readonly annotationsRepo?: { clear(): Promise<void> };
  readonly documentsRepo: { put(document: DocumentRef): Promise<void>; clear?(): Promise<void> };
  readonly tagsRepo: { upsert(tag: Tag): Promise<Tag>; clear?(): Promise<void> };
  readonly settingsStore?: BackupSettingsStore;
}

export interface BackupSettingsStore {
  get?(): Promise<Record<string, unknown>> | Record<string, unknown>;
  set(settings: Record<string, unknown>): Promise<void> | void;
  merge?(settings: Record<string, unknown>): Promise<void> | void;
  clear?(): Promise<void> | void;
}

const TOP_LEVEL_KEYS = [
  'schema',
  'version',
  'exportedAt',
  'app',
  'annotations',
  'documents',
  'tags',
  'settings',
] as const;

export function buildBackup(input: BuildBackupInput): AnnotaurBackupV1 {
  return {
    schema: 'annotaur.backup',
    version: 1,
    exportedAt: input.exportedAt ?? Date.now(),
    app: { name: 'Annotaur', version: input.appVersion ?? '0.0.0' },
    annotations: [...input.annotations],
    documents: [...input.documents],
    tags: [...input.tags],
    settings: { ...(input.settings ?? {}) },
  };
}

export function serializeBackup(backup: AnnotaurBackupV1): string {
  return `${stableStringify(backup, 0)}\n`;
}

export function parseBackup(text: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    return { ok: false, reason: 'invalid-json', details: errorMessage(error) };
  }
  if (!isRecord(parsed)) return malformed('Backup root must be an object.');
  const topLevelError = validateTopLevelKeys(parsed);
  if (topLevelError !== null) return malformed(topLevelError);
  if (parsed.schema !== 'annotaur.backup') return { ok: false, reason: 'unknown-schema' };
  if (parsed.version !== 1) return { ok: false, reason: 'unsupported-version' };
  if (typeof parsed.exportedAt !== 'number' || !Number.isFinite(parsed.exportedAt)) {
    return malformed('exportedAt must be a number.');
  }
  if (!isRecord(parsed.app)) return malformed('app must be an object.');
  if (parsed.app.name !== 'Annotaur' || typeof parsed.app.version !== 'string') {
    return malformed('app must include name and version.');
  }
  if (!Array.isArray(parsed.annotations)) return malformed('annotations must be an array.');
  if (!Array.isArray(parsed.documents)) return malformed('documents must be an array.');
  if (!Array.isArray(parsed.tags)) return malformed('tags must be an array.');
  if (!isPlainSettings(parsed.settings)) return malformed('settings must be an object.');

  const annotations = parseArray(parsed.annotations, parseAnnotationLike, 'annotations');
  if (!annotations.ok) return malformed(annotations.details);
  const documents = parseArray(parsed.documents, parseDocumentLike, 'documents');
  if (!documents.ok) return malformed(documents.details);
  const tags = parseArray(parsed.tags, parseTagLike, 'tags');
  if (!tags.ok) return malformed(tags.details);

  return {
    ok: true,
    backup: {
      schema: 'annotaur.backup',
      version: 1,
      exportedAt: parsed.exportedAt,
      app: { name: 'Annotaur', version: parsed.app.version },
      annotations: annotations.items,
      documents: documents.items,
      tags: tags.items,
      settings: cloneRecord(parsed.settings),
    },
  };
}

export async function applyBackup(
  backup: BackupContentInput,
  deps: BackupApplyDeps,
  options: { readonly mode: 'merge' | 'replace' },
): Promise<{ readonly imported: number; readonly skipped: number }> {
  if (options.mode === 'replace') {
    await deps.annotationsRepo?.clear();
    if (deps.documentsRepo.clear !== undefined) await deps.documentsRepo.clear();
    if (deps.tagsRepo.clear !== undefined) await deps.tagsRepo.clear();
    await deps.settingsStore?.clear?.();
  }

  for (const document of backup.documents) await deps.documentsRepo.put(document);
  for (const tag of backup.tags) await deps.tagsRepo.upsert(tag);
  const result = await deps.annotationsService.bulkImport(backup.annotations, { origin: 'user' });
  if (backup.settings !== undefined && deps.settingsStore !== undefined) {
    if (options.mode === 'merge' && deps.settingsStore.merge !== undefined) {
      await deps.settingsStore.merge(backup.settings);
    } else if (options.mode === 'merge' && deps.settingsStore.get !== undefined) {
      const previous = await deps.settingsStore.get();
      await deps.settingsStore.set({ ...previous, ...backup.settings });
    } else {
      await deps.settingsStore.set(backup.settings);
    }
  }
  return { imported: result.imported, skipped: 0 };
}

const stableStringify = (value: unknown, depth: number): string => {
  const indent = '  '.repeat(depth);
  const nextIndent = '  '.repeat(depth + 1);
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[\n${value.map((item) => `${nextIndent}${stableStringify(item, depth + 1)}`).join(',\n')}\n${indent}]`;
  }
  if (isRecord(value)) {
    const keys = orderedKeys(value);
    if (keys.length === 0) return '{}';
    return `{\n${keys
      .map(
        (key) => `${nextIndent}${JSON.stringify(key)}: ${stableStringify(value[key], depth + 1)}`,
      )
      .join(',\n')}\n${indent}}`;
  }
  return 'null';
};

const orderedKeys = (record: Record<string, unknown>): string[] => {
  const explicit = TOP_LEVEL_KEYS.filter((key) =>
    Object.prototype.hasOwnProperty.call(record, key),
  );
  const rest = Object.keys(record)
    .filter((key) => !explicit.includes(key as (typeof TOP_LEVEL_KEYS)[number]))
    .sort((left, right) => left.localeCompare(right));
  return [...explicit, ...rest];
};

const validateTopLevelKeys = (record: Record<string, unknown>): string | null => {
  const expected = new Set<string>(TOP_LEVEL_KEYS);
  for (const key of Object.keys(record)) {
    if (!expected.has(key)) return `Unexpected top-level key: ${key}.`;
  }
  for (const key of TOP_LEVEL_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) return `Missing top-level key: ${key}.`;
  }
  return null;
};

const parseArray = <Item>(
  rows: readonly unknown[],
  parser: (value: unknown) => Item | null,
  name: string,
):
  | { readonly ok: true; readonly items: readonly Item[] }
  | { readonly ok: false; readonly details: string } => {
  const items: Item[] = [];
  for (const [index, row] of rows.entries()) {
    const item = parser(row);
    if (item === null) return { ok: false, details: `${name}[${index}] is malformed.` };
    items.push(item);
  }
  return { ok: true, items };
};

const parseAnnotationLike = (value: unknown): Annotation | null => {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.documentId !== 'string' ||
    !isStringUnion(value.kind, ['highlight', 'note']) ||
    !isStringUnion(value.color, ['yellow', 'red', 'green', 'blue', 'orange', 'purple']) ||
    typeof value.selectedText !== 'string' ||
    typeof value.note !== 'string' ||
    !Array.isArray(value.tags) ||
    !value.tags.every((tag) => typeof tag === 'string') ||
    typeof value.favorite !== 'boolean' ||
    !isValidAnchorBundle(value.anchors) ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string' ||
    typeof value.revision !== 'number' ||
    !(typeof value.deletedAt === 'string' || value.deletedAt === null)
  ) {
    return null;
  }
  return {
    id: annotationId(value.id),
    documentId: documentId(value.documentId),
    kind: value.kind,
    color: value.color,
    selectedText: value.selectedText,
    note: value.note,
    tags: value.tags.map(tagId),
    favorite: value.favorite,
    anchors: value.anchors,
    createdAt: iso8601(value.createdAt),
    updatedAt: iso8601(value.updatedAt),
    revision: value.revision,
    deletedAt: value.deletedAt === null ? null : iso8601(value.deletedAt),
  };
};

const parseDocumentLike = (value: unknown): DocumentRef | null => {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.url !== 'string' ||
    typeof value.canonicalUrl !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.updatedAt !== 'string'
  ) {
    return null;
  }
  return {
    id: documentId(value.id),
    url: value.url,
    canonicalUrl: value.canonicalUrl,
    title: value.title,
    createdAt: iso8601(value.createdAt),
    updatedAt: iso8601(value.updatedAt),
  };
};

const parseTagLike = (value: unknown): Tag | null => {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.createdAt !== 'string'
  ) {
    return null;
  }
  if (
    value.color !== undefined &&
    !isStringUnion(value.color, ['yellow', 'red', 'green', 'blue', 'orange', 'purple'])
  ) {
    return null;
  }
  return value.color === undefined
    ? { id: tagId(value.id), name: value.name, createdAt: iso8601(value.createdAt) }
    : {
        id: tagId(value.id),
        name: value.name,
        color: value.color,
        createdAt: iso8601(value.createdAt),
      };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPlainSettings = (value: unknown): value is Record<string, unknown> => isRecord(value);

const cloneRecord = (record: Record<string, unknown>): Record<string, unknown> => ({ ...record });

const isStringUnion = <Value extends string>(
  value: unknown,
  allowed: readonly Value[],
): value is Value => typeof value === 'string' && allowed.includes(value as Value);

const malformed = (details: string): ParseBackupResult => ({
  ok: false,
  reason: 'malformed',
  details,
});

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
