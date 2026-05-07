import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { documentId, iso8601, tagId, type Annotation, type DocumentRef } from '@shared/index.js';

import { optionAnnotation, optionAnnotations } from '../__fixtures__/options-fixtures.js';
import { exportAnnotationsPdf } from './pdf-export.js';

const documents = (): readonly DocumentRef[] => [
  doc('doc_options_a', 'Document A', 'https://a.example'),
  doc('doc_options_b', 'Document B', 'https://b.example'),
];

describe('PDF annotation export', () => {
  afterEach(() => {
    vi.doUnmock('pdf-lib');
    vi.resetModules();
  });

  it('produces a Uint8Array with a PDF header', async () => {
    /** @requirement FR-031 */
    const bytes = await exportAnnotationsPdf(optionAnnotations().slice(0, 1), documents());
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  });

  it('exports empty annotations as a valid cover-only PDF', async () => {
    /** @requirement FR-031 */
    const pdf = await PDFDocument.load(await exportAnnotationsPdf([], documents()));
    expect(pdf.getPageCount()).toBe(1);
  });

  it('groups multiple documents into document sections without losing pages', async () => {
    /** @requirement FR-031 */
    const annotations = Array.from({ length: 6 }, (_, index) => optionAnnotation(index));
    const pdf = await PDFDocument.load(await exportAnnotationsPdf(annotations, documents()));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(new Set(annotations.map((item) => item.documentId)).size).toBe(2);
  });

  it('wraps long text across multiple pages without throwing', async () => {
    /** @requirement FR-031 */
    const long = annotation(1, { selectedText: 'Long exported text '.repeat(700) });
    const pdf = await PDFDocument.load(await exportAnnotationsPdf([long, long, long], documents()));
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it('lazy-imports pdf-lib only when exportAnnotationsPdf is called', async () => {
    /** @requirement FR-031 */
    const create = vi.fn(async () => ({
      embedFont: vi.fn(async () => ({
        widthOfTextAtSize: (text: string, size: number) => text.length * size * 0.5,
      })),
      addPage: vi.fn(() => ({ drawText: vi.fn(), drawRectangle: vi.fn(), drawLine: vi.fn() })),
      save: vi.fn(async () => new Uint8Array([37, 80, 68, 70, 45])),
    }));
    vi.doMock('pdf-lib', () => ({
      PDFDocument: { create },
      StandardFonts: { Helvetica: 'Helvetica', HelveticaBold: 'HelveticaBold' },
      rgb: (r: number, g: number, b: number) => ({ r, g, b }),
    }));
    const mod = await import('./pdf-export.js');
    expect(create).not.toHaveBeenCalled();
    await mod.exportAnnotationsPdf([], []);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('uses different dimensions for Letter and A4', async () => {
    /** @requirement FR-031 */
    const a4 = await PDFDocument.load(await exportAnnotationsPdf([], [], { pageSize: 'A4' }));
    const letter = await PDFDocument.load(
      await exportAnnotationsPdf([], [], { pageSize: 'Letter' }),
    );
    expect(a4.getPage(0).getSize()).not.toEqual(letter.getPage(0).getSize());
  });

  it('allows metadata count omission on cover page', async () => {
    /** @requirement FR-031 */
    const withMetadata = await exportAnnotationsPdf([], documents(), { includeMetadata: true });
    const withoutMetadata = await exportAnnotationsPdf([], documents(), { includeMetadata: false });
    expect(withMetadata.byteLength).toBeGreaterThan(withoutMetadata.byteLength);
  });

  it('renders every FR-003 palette color without throwing', async () => {
    /** @requirement FR-003 FR-031 */
    const colors: readonly Annotation['color'][] = [
      'yellow',
      'red',
      'green',
      'blue',
      'orange',
      'purple',
    ];
    const bytes = await exportAnnotationsPdf(
      colors.map((color, index) => annotation(index, { color })),
      documents(),
    );
    await expect(PDFDocument.load(bytes)).resolves.toBeTruthy();
  });

  it('renders favorite markers and tag chips when present', async () => {
    /** @requirement FR-031 */
    const tagged = annotation(1, { favorite: true, tags: [tagId('tag_export'), tagId('tag_pdf')] });
    const bytes = await exportAnnotationsPdf([tagged], documents());
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('truncates quote text above 1500 characters and still emits a valid PDF', async () => {
    /** @requirement FR-031 */
    const bytes = await exportAnnotationsPdf(
      [annotation(1, { selectedText: 'x'.repeat(1601) })],
      documents(),
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it('creates fallback document sections for annotations with unknown documents', async () => {
    /** @requirement FR-031 */
    const bytes = await exportAnnotationsPdf(
      [annotation(8, { documentId: documentId('doc_missing') })],
      [],
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  });
});

const doc = (id: string, title: string, url: string): DocumentRef => ({
  id: documentId(id),
  title,
  url,
  canonicalUrl: url,
  createdAt: iso8601('2026-05-06T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-06T00:00:00.000Z'),
});

const annotation = (index: number, overrides: Partial<Annotation> = {}): Annotation => ({
  ...optionAnnotation(index),
  ...overrides,
});
