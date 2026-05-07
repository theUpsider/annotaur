import {
  annotationId,
  cssSelector,
  documentId,
  iso8601,
  type Annotation,
  type AnnotationColor,
} from '@shared/index.js';

const colors: readonly AnnotationColor[] = ['yellow', 'red', 'green', 'blue', 'orange', 'purple'];

export const popupAnnotation = (
  index: number,
  color: AnnotationColor = colors[index % colors.length] ?? 'yellow',
): Annotation => ({
  id: annotationId(`ann_popup_${index}`),
  documentId: documentId(`doc_popup_${Math.floor(index / 3)}`),
  kind: 'highlight',
  color,
  selectedText: `Memorable clipped passage number ${index} from the active research page`,
  note: index % 2 === 0 ? `Note ${index}` : '',
  tags: [],
  favorite: index % 4 === 0,
  anchors: [{ kind: 'fragment', selector: cssSelector('body') }],
  createdAt: iso8601(new Date(Date.UTC(2026, 4, Math.max(1, 7 - index))).toISOString()),
  updatedAt: iso8601(new Date(Date.UTC(2026, 4, Math.max(1, 7 - index), 12)).toISOString()),
  revision: 1,
  deletedAt: null,
});

export const popupRecentAnnotations = (count = 6): readonly Annotation[] =>
  Array.from({ length: count }, (_, index) => popupAnnotation(index));

export const popupStatsFixture = () => ({
  total: 6,
  today: 1,
  thisWeek: 6,
  byColor: { yellow: 1, red: 1, green: 1, blue: 1, orange: 1, purple: 1 },
});

export const popupSelectionProbe = (hasSelection = true) => ({
  type: 'selection.probe' as const,
  requestId: 'fixture-selection',
  hasSelection,
  ...(hasSelection ? { snippet: 'Selected text ready for annotation' } : {}),
});

export const popupListResponse = (count = 6) => ({
  type: 'annotations.list' as const,
  requestId: 'fixture-list',
  annotations: popupRecentAnnotations(count),
});
