// @requirement FR-007 FR-008 FR-009 FR-159 FR-160

type Brand<Name extends string> = { readonly __brand: Name };

export type AnnotationId = string & Brand<'AnnotationId'>;
export type DocumentId = string & Brand<'DocumentId'>;
export type AnchorId = string & Brand<'AnchorId'>;
export type TagId = string & Brand<'TagId'>;
export type AttachmentId = string & Brand<'AttachmentId'>;
export type RevisionId = string & Brand<'RevisionId'>;
export type Iso8601 = string & Brand<'Iso8601'>;

export const annotationId = (raw: string): AnnotationId => raw as AnnotationId;
export const documentId = (raw: string): DocumentId => raw as DocumentId;
export const anchorId = (raw: string): AnchorId => raw as AnchorId;
export const tagId = (raw: string): TagId => raw as TagId;
export const attachmentId = (raw: string): AttachmentId => raw as AttachmentId;
export const revisionId = (raw: string): RevisionId => raw as RevisionId;
export const iso8601 = (raw: string): Iso8601 => raw as Iso8601;

export const newId = (prefix: string): string => `${prefix}${globalThis.crypto.randomUUID()}`;

export const newAnnotationId = (): AnnotationId => annotationId(newId('ann_'));
export const newDocumentId = (): DocumentId => documentId(newId('doc_'));
export const newAnchorId = (): AnchorId => anchorId(newId('anc_'));
export const newTagId = (): TagId => tagId(newId('tag_'));
export const newAttachmentId = (): AttachmentId => attachmentId(newId('att_'));
export const newRevisionId = (): RevisionId => revisionId(newId('rev_'));

const hasPrefix = (value: unknown, prefix: string): value is string =>
  typeof value === 'string' && value.startsWith(prefix) && value.length > prefix.length;

export const isAnnotationId = (value: unknown): value is AnnotationId => hasPrefix(value, 'ann_');
export const isDocumentId = (value: unknown): value is DocumentId => hasPrefix(value, 'doc_');
export const isAnchorId = (value: unknown): value is AnchorId => hasPrefix(value, 'anc_');
export const isTagId = (value: unknown): value is TagId => hasPrefix(value, 'tag_');
export const isAttachmentId = (value: unknown): value is AttachmentId => hasPrefix(value, 'att_');
export const isRevisionId = (value: unknown): value is RevisionId => hasPrefix(value, 'rev_');

export const parseIso = (value: string): Date | null => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString() === value ? parsed : null;
};

export const isIso8601 = (value: unknown): value is Iso8601 =>
  typeof value === 'string' && parseIso(value) !== null;

export const nowIso = (): Iso8601 => iso8601(new Date().toISOString());

export const compareIso = (a: Iso8601, b: Iso8601): -1 | 0 | 1 => {
  if (a < b) {
    return -1;
  }

  if (a > b) {
    return 1;
  }

  return 0;
};
