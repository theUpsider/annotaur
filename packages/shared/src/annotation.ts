// @requirement FR-001 FR-002 FR-004 FR-007 FR-009 FR-065 FR-066 FR-159 FR-160

import type { AnchorBundle } from './anchor.js';
import {
  nowIso,
  newAnnotationId,
  type AnnotationId,
  type DocumentId,
  type Iso8601,
  type TagId,
} from './ids.js';

export const ANNOTATION_COLORS = ['yellow', 'red', 'green', 'blue', 'orange', 'purple'] as const;
export type AnnotationColor = (typeof ANNOTATION_COLORS)[number];

export type AnnotationKind = 'highlight' | 'note';

export interface Annotation {
  readonly id: AnnotationId;
  readonly documentId: DocumentId;
  readonly kind: AnnotationKind;
  readonly color: AnnotationColor;
  readonly selectedText: string;
  readonly note: string;
  readonly tags: readonly TagId[];
  readonly favorite: boolean;
  readonly anchors: AnchorBundle;
  readonly createdAt: Iso8601;
  readonly updatedAt: Iso8601;
  readonly revision: number;
  readonly deletedAt: Iso8601 | null;
}

export interface CreateAnnotationInput {
  readonly documentId: DocumentId;
  readonly kind?: AnnotationKind;
  readonly color?: AnnotationColor;
  readonly selectedText: string;
  readonly note?: string;
  readonly tags?: readonly TagId[];
  readonly anchors: AnchorBundle;
}

export type AnnotationPatch = Partial<
  Pick<Annotation, 'kind' | 'color' | 'note' | 'tags' | 'favorite' | 'anchors'>
>;

export const isAnnotationColor = (value: unknown): value is AnnotationColor =>
  typeof value === 'string' && ANNOTATION_COLORS.includes(value as AnnotationColor);

export const isAnnotationKind = (value: unknown): value is AnnotationKind =>
  value === 'highlight' || value === 'note';

export const createAnnotation = (input: CreateAnnotationInput): Annotation => {
  const createdAt = nowIso();

  return {
    id: newAnnotationId(),
    documentId: input.documentId,
    kind: input.kind ?? 'highlight',
    color: input.color ?? 'yellow',
    selectedText: input.selectedText,
    note: input.note ?? '',
    tags: input.tags ?? [],
    favorite: false,
    anchors: input.anchors,
    createdAt,
    updatedAt: createdAt,
    revision: 1,
    deletedAt: null,
  };
};

export const updateAnnotation = (prev: Annotation, patch: AnnotationPatch): Annotation => ({
  ...prev,
  ...patch,
  revision: prev.revision + 1,
  updatedAt: nowIso(),
});

export const softDeleteAnnotation = (prev: Annotation, at: Iso8601 = nowIso()): Annotation => ({
  ...prev,
  deletedAt: at,
  revision: prev.revision + 1,
  updatedAt: at,
});
