import { describe, expect, it } from 'vitest';
import {
  invalidAnnotationPayload,
  optionAnnotations,
  optionsDefaultSettings,
  optionsWebDavSettings,
  partialAnnotationPayload,
  sampleJsonExport,
  sampleMarkdownExport,
  sampleSettingsExport,
  validSettingsEnvelope,
} from '../__fixtures__/options-fixtures.js';
import {
  parseAnnotationsJson,
  parseAnnotationsMarkdown,
  parseSettings,
  serializeAnnotationsJson,
  serializeAnnotationsMarkdown,
  serializeSettings,
} from './import-export.js';

describe('options import/export helpers', () => {
  it('round-trips annotation JSON losslessly for core fields', () => {
    const annotations = optionAnnotations();
    const parsed = parseAnnotationsJson(serializeAnnotationsJson(annotations));
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.annotations.map((item) => item.id)).toEqual(annotations.map((item) => item.id));
  });

  it('Markdown export contains documents, snippets, notes, and colors', () => {
    const markdown = serializeAnnotationsMarkdown(optionAnnotations());
    expect(markdown).toContain('# Document doc_options_a');
    expect(markdown).toContain('Exportable annotation snippet 0');
    expect(markdown).toContain('- Color: yellow');
  });

  it('parseAnnotationsJson rejects rows missing an id with errors', () => {
    const parsed = parseAnnotationsJson(invalidAnnotationPayload());
    expect(parsed.annotations).toHaveLength(0);
    expect(parsed.errors[0]).toContain('missing or invalid annotation id');
  });

  it('partial JSON parse continues after per-row errors', () => {
    const parsed = parseAnnotationsJson(partialAnnotationPayload());
    expect(parsed.annotations).toHaveLength(2);
    expect(parsed.errors).toHaveLength(1);
  });

  it('settings serialize uses a versioned envelope', () => {
    const serialized = serializeSettings(optionsDefaultSettings());
    expect(serialized).toContain('"version": 1');
    expect(parseSettings(serialized).errors).toHaveLength(0);
  });

  it('unknown settings envelope version returns an error without throwing', () => {
    const parsed = parseSettings(JSON.stringify({ version: 2, settings: {} }));
    expect(parsed.settings).toBeUndefined();
    expect(parsed.errors[0]).toContain('Unsupported');
  });

  it('invalid settings JSON returns parse errors', () => {
    const parsed = parseSettings('{bad json');
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.settings).toBeUndefined();
  });

  it('Markdown parser imports blockquotes best-effort', () => {
    const parsed = parseAnnotationsMarkdown('Intro\n> one quote\n\n> second quote');
    expect(parsed.annotations).toHaveLength(2);
    expect(parsed.errors).toHaveLength(0);
  });

  it('Markdown parser reports no blockquotes as an error', () => {
    const parsed = parseAnnotationsMarkdown('plain prose only');
    expect(parsed.annotations).toHaveLength(0);
    expect(parsed.errors[0]).toContain('No blockquoted annotations');
  });

  it('JSON parser handles invalid JSON without throwing', () => {
    const parsed = parseAnnotationsJson('[');
    expect(parsed.annotations).toHaveLength(0);
    expect(parsed.errors).toHaveLength(1);
  });

  it('sample fixtures cover both export formats and settings envelopes', () => {
    expect(sampleJsonExport()).toContain('ann_options_0');
    expect(sampleMarkdownExport()).toContain('Document doc_options_b');
    expect(sampleSettingsExport()).toContain('"version": 1');
    expect(validSettingsEnvelope().settings.webdav.url).toContain('dav.example');
    expect(optionsWebDavSettings().sync.intervalMinutes).toBe(30);
  });

  it('parseSettings reports missing settings separately from unknown versions', () => {
    const parsed = parseSettings(JSON.stringify({ version: 1 }));
    expect(parsed.errors[0]).toContain('missing settings');
    expect(parsed.settings).toBeUndefined();
  });

  it('parses top-level annotation arrays and fills timestamp defaults', () => {
    const parsed = parseAnnotationsJson(
      JSON.stringify([
        { id: 'ann_array_1', documentId: 'doc_array', selectedText: 'array row', color: 'purple' },
      ]),
    );
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.annotations[0]?.updatedAt).toContain('T');
  });

  it('returns no-annotation errors for unrelated JSON objects', () => {
    const parsed = parseAnnotationsJson(JSON.stringify({ records: [] }));
    expect(parsed.annotations).toHaveLength(0);
    expect(parsed.errors[0]).toContain('No annotations');
  });
});
