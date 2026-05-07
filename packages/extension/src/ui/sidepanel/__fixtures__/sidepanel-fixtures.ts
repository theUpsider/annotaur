// @requirement FR-002 FR-007 FR-008 FR-010

import {
  ANNOTATION_COLORS,
  annotationId,
  documentId,
  iso8601,
  tagId,
  type Annotation,
  type AnnotationColor,
  type DocumentRef,
  type TagId,
} from '@shared/index.js';

export const fixtureTags = [
  tagId('tag_react'),
  tagId('tag_design'),
  tagId('tag_research'),
  tagId('tag_api'),
  tagId('tag_perf'),
  tagId('tag_accessibility'),
] as const;

export const makeDocuments = (): readonly DocumentRef[] => [
  doc(1, 'React Patterns Field Guide', 'https://example.com/react-patterns'),
  doc(2, 'Design Systems Handbook', 'https://example.com/design-systems'),
  doc(3, 'Browser Extension Notes', 'https://example.com/extensions'),
];

export const makeAnnotations = (count = 50): readonly Annotation[] => {
  const documents = makeDocuments();
  return Array.from({ length: count }, (_, index) => {
    const document = documents[index % documents.length]!;
    const color = ANNOTATION_COLORS[index % ANNOTATION_COLORS.length]!;
    const primaryTag = fixtureTags[index % fixtureTags.length]!;
    const secondaryTag = fixtureTags[(index + 2) % fixtureTags.length]!;
    const created = new Date(Date.UTC(2026, 4, 7, 12, 0, 0) - index * 3_600_000).toISOString();
    return {
      id: annotationId(`ann_sidepanel_${String(index + 1).padStart(3, '0')}`),
      documentId: document.id,
      kind: index % 7 === 0 ? 'note' : 'highlight',
      color,
      selectedText: `${index % 2 === 0 ? 'React' : 'Annotation'} insight ${index + 1}: ${sampleText(index)}`,
      note: index % 3 === 0 ? `Follow up note for ${primaryTag}` : '',
      tags: index % 5 === 0 ? [primaryTag, secondaryTag] : [primaryTag],
      favorite: index % 7 === 0,
      anchors: [
        { kind: 'text-quote', exact: `insight ${index + 1}`, prefix: 'before ', suffix: ' after' },
      ],
      createdAt: iso8601(created),
      updatedAt: iso8601(created),
      revision: 1,
      deletedAt: null,
    } satisfies Annotation;
  });
};

export const makeSidepanelFixture = (): {
  readonly documents: readonly DocumentRef[];
  readonly annotations: readonly Annotation[];
  readonly colors: readonly AnnotationColor[];
  readonly tags: readonly TagId[];
} => ({
  documents: makeDocuments(),
  annotations: makeAnnotations(),
  colors: ANNOTATION_COLORS,
  tags: fixtureTags,
});

const doc = (index: number, title: string, url: string): DocumentRef => ({
  id: documentId(`doc_sidepanel_${index}`),
  url,
  canonicalUrl: url,
  title,
  createdAt: iso8601(`2026-05-0${index}T09:00:00.000Z`),
  updatedAt: iso8601(`2026-05-0${index}T09:00:00.000Z`),
});

const sampleText = (index: number): string =>
  [
    'virtual lists stay responsive when row work is bounded',
    'side panels need dense but calm information architecture',
    'keyboard users expect selection range semantics',
    'color and tag filters support quick annotation triage',
  ][index % 4]!;
