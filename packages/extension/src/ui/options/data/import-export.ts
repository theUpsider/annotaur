// @requirement FR-029 FR-030 FR-032 FR-033 FR-034 A11Y-001

import {
  annotationId,
  cssSelector,
  documentId,
  iso8601,
  isAnnotationId,
  type Annotation,
} from '@shared/index.js';
import { parseSettingsValue, type AnnotaurSettings } from './settings-store.js';
import { parseBackup, type AnnotaurBackupV1 } from './backup.js';

export interface ParseAnnotationsResult {
  readonly annotations: readonly Annotation[];
  readonly errors: readonly string[];
}
export interface ParseSettingsResult {
  readonly settings?: AnnotaurSettings;
  readonly errors: readonly string[];
}
export type ParseImportResult =
  | {
      readonly kind: 'backup';
      readonly backup: AnnotaurBackupV1;
      readonly errors: readonly string[];
    }
  | {
      readonly kind: 'annotations';
      readonly annotations: readonly Annotation[];
      readonly errors: readonly string[];
    };

export const serializeAnnotationsJson = (annotations: readonly Annotation[]): string =>
  JSON.stringify({ annotations }, null, 2);
export const serializeAnnotationsMarkdown = (annotations: readonly Annotation[]): string => {
  // Decision: Markdown is grouped by document id with blockquoted snippets and color/note bullets; arbitrary Markdown input is best-effort, not lossless.
  const groups = new Map<string, Annotation[]>();
  for (const annotation of annotations)
    groups.set(annotation.documentId, [...(groups.get(annotation.documentId) ?? []), annotation]);
  return [...groups.entries()]
    .map(([doc, items]) =>
      [
        `# Document ${doc}`,
        ...items.map(
          (item) =>
            `\n> ${item.selectedText}\n\n- Color: ${item.color}\n- Note: ${item.note || '—'}\n- Created: ${item.createdAt}`,
        ),
      ].join('\n'),
    )
    .join('\n\n');
};
export const parseAnnotationsJson = (text: string): ParseAnnotationsResult => {
  try {
    const parsed = JSON.parse(text) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.annotations)
        ? parsed.annotations
        : [];
    const errors: string[] = [];
    const annotations: Annotation[] = [];
    rows.forEach((row, index) => {
      const annotation = parseAnnotation(row);
      if (annotation === null) errors.push(`Row ${index + 1}: missing or invalid annotation id.`);
      else annotations.push(annotation);
    });
    if (rows.length === 0) errors.push('No annotations found.');
    return { annotations, errors };
  } catch (error) {
    return { annotations: [], errors: [error instanceof Error ? error.message : 'Invalid JSON.'] };
  }
};
export const parseImportText = (name: string, text: string): ParseImportResult => {
  if (!name.endsWith('.md')) {
    const backup = parseBackup(text);
    if (backup.ok) return { kind: 'backup', backup: backup.backup, errors: [] };
  }
  const annotations = name.endsWith('.md')
    ? parseAnnotationsMarkdown(text)
    : parseAnnotationsJson(text);
  return { kind: 'annotations', annotations: annotations.annotations, errors: annotations.errors };
};
export const parseAnnotationsMarkdown = (text: string): ParseAnnotationsResult => {
  const annotations = text
    .split('\n> ')
    .slice(1)
    .map((chunk, index) => fallbackAnnotation(index, chunk.split('\n')[0] ?? 'Imported note'));
  return {
    annotations,
    errors: annotations.length === 0 ? ['No blockquoted annotations found.'] : [],
  };
};
export const serializeSettings = (settings: AnnotaurSettings): string =>
  JSON.stringify({ version: 1, settings }, null, 2);
export const parseSettings = (text: string): ParseSettingsResult => {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!isRecord(parsed) || parsed.version !== 1)
      return { errors: ['Unsupported settings envelope version.'] };
    if (!isRecord(parsed.settings)) return { errors: ['Settings envelope is missing settings.'] };
    return { settings: parseSettingsValue(parsed.settings), errors: [] };
  } catch (error) {
    return { errors: [error instanceof Error ? error.message : 'Invalid settings JSON.'] };
  }
};
const parseAnnotation = (row: unknown): Annotation | null => {
  if (!isRecord(row) || !isAnnotationId(row.id)) return null;
  return {
    id: row.id,
    documentId:
      typeof row.documentId === 'string' ? documentId(row.documentId) : documentId('doc_import'),
    kind: row.kind === 'note' ? 'note' : 'highlight',
    color:
      row.color === 'red' ||
      row.color === 'green' ||
      row.color === 'blue' ||
      row.color === 'orange' ||
      row.color === 'purple'
        ? row.color
        : 'yellow',
    selectedText: typeof row.selectedText === 'string' ? row.selectedText : '',
    note: typeof row.note === 'string' ? row.note : '',
    tags: [],
    favorite: typeof row.favorite === 'boolean' ? row.favorite : false,
    anchors: [{ kind: 'fragment', selector: cssSelector('body') }],
    createdAt:
      typeof row.createdAt === 'string'
        ? iso8601(row.createdAt)
        : iso8601(new Date().toISOString()),
    updatedAt:
      typeof row.updatedAt === 'string'
        ? iso8601(row.updatedAt)
        : iso8601(new Date().toISOString()),
    revision: typeof row.revision === 'number' ? row.revision : 1,
    deletedAt: null,
  };
};
const fallbackAnnotation = (index: number, selectedText: string): Annotation => ({
  id: annotationId(`ann_md_${index}`),
  documentId: documentId('doc_markdown'),
  kind: 'highlight',
  color: 'yellow',
  selectedText,
  note: '',
  tags: [],
  favorite: false,
  anchors: [{ kind: 'fragment', selector: cssSelector('body') }],
  createdAt: iso8601(new Date().toISOString()),
  updatedAt: iso8601(new Date().toISOString()),
  revision: 1,
  deletedAt: null,
});
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
