import { annotationId, cssSelector, documentId, iso8601, type Annotation } from '@shared/index.js';
import { defaultSettings } from '../data/settings-store.js';
import { serializeAnnotationsJson, serializeAnnotationsMarkdown } from '../data/import-export.js';

export const optionsDefaultSettings = () => defaultSettings();
export const optionAnnotation = (index: number): Annotation => ({
  id: annotationId(`ann_options_${index}`),
  documentId: documentId(index < 5 ? 'doc_options_a' : 'doc_options_b'),
  kind: 'highlight',
  color: ['yellow', 'red', 'green', 'blue', 'orange', 'purple'][index % 6] as Annotation['color'],
  selectedText: `Exportable annotation snippet ${index}`,
  note: `Color-coded note ${index}`,
  tags: [],
  favorite: index % 3 === 0,
  anchors: [{ kind: 'fragment', selector: cssSelector('body') }],
  createdAt: iso8601(new Date(Date.UTC(2026, 4, 1 + index)).toISOString()),
  updatedAt: iso8601(new Date(Date.UTC(2026, 4, 1 + index, 1)).toISOString()),
  revision: 1,
  deletedAt: null,
});
export const optionAnnotations = (): readonly Annotation[] =>
  Array.from({ length: 10 }, (_, index) => optionAnnotation(index));
export const sampleJsonExport = (): string => serializeAnnotationsJson(optionAnnotations());
export const sampleMarkdownExport = (): string => serializeAnnotationsMarkdown(optionAnnotations());
export const sampleSettingsExport = (): string =>
  JSON.stringify({ version: 1, settings: defaultSettings() }, null, 2);

export const optionsWebDavSettings = () => ({
  ...defaultSettings(),
  webdav: {
    url: 'https://dav.example.com/remote.php/dav/files/david',
    username: 'david',
    password: 'secret',
    syncOnChange: true,
    lastSync: Date.UTC(2026, 4, 7, 10, 30),
  },
  theme: 'dark' as const,
  sync: { intervalMinutes: 30 },
});

export const validSettingsEnvelope = () => ({ version: 1, settings: optionsWebDavSettings() });

export const invalidAnnotationPayload = (): string =>
  JSON.stringify({ annotations: [{ documentId: 'doc_missing_id', selectedText: 'Missing id' }] });

export const partialAnnotationPayload = (): string =>
  JSON.stringify({
    annotations: [optionAnnotation(1), { selectedText: 'bad row' }, optionAnnotation(2)],
  });

export const sampleCommands = () => [
  { name: 'create-annotation', description: 'Annotate current selection', shortcut: 'Alt+A' },
  { name: 'toggle-sidepanel', description: 'Open Annotaur side panel', shortcut: 'Alt+S' },
  { name: 'search-annotations', description: 'Focus annotation search', shortcut: '' },
];
