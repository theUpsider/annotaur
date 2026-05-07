import {
  annotationId,
  documentId,
  iso8601,
  tagId,
  type AnchorBundle,
  type Annotation,
} from '@shared/index.js';

import { DB_NAME } from '@/storage/index.js';

export const resetDatabase = async (): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('deleteDatabase failed'));
    request.onblocked = () => reject(new Error('deleteDatabase blocked'));
  });
};

const anchors: AnchorBundle = [
  { kind: 'text-quote', exact: 'annotated text', prefix: '', suffix: '' },
];

export const makeAnnotation = (index: number, overrides: Partial<Annotation> = {}): Annotation => ({
  id: annotationId(`ann_${index}`),
  documentId: documentId('doc_1'),
  kind: 'highlight',
  color: 'yellow',
  selectedText: `Selected text ${index}`,
  note: `Note ${index}`,
  tags: [],
  favorite: false,
  anchors,
  createdAt: iso8601(`2026-05-06T00:00:0${index % 10}.000Z`),
  updatedAt: iso8601(`2026-05-06T00:00:0${index % 10}.000Z`),
  revision: 1,
  deletedAt: null,
  ...overrides,
});

export const docOne = documentId('doc_1');
export const docTwo = documentId('doc_2');
export const tagOne = tagId('tag_1');
export const tagTwo = tagId('tag_2');
