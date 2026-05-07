// @requirement FR-003 FR-031

import {
  ANNOTATION_COLORS,
  type Annotation,
  type AnnotationColor,
  type DocumentId,
  type DocumentRef,
} from '@shared/index.js';
import type {
  PDFDocument as PdfDocumentClass,
  PDFFont,
  PDFPage,
  RGB,
  rgb as pdfRgb,
} from 'pdf-lib';

export interface PdfExportOptions {
  readonly title?: string;
  readonly includeMetadata?: boolean;
  readonly pageSize?: 'A4' | 'Letter';
}

type PdfDoc = Awaited<ReturnType<typeof PdfDocumentClass.create>>;
type PdfRgbFactory = typeof pdfRgb;

interface DrawState {
  readonly pdf: PdfDoc;
  page: PDFPage;
  y: number;
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  readonly bodySize: number;
  readonly h1Size: number;
  readonly h2Size: number;
  readonly swatchSize: number;
  readonly regular: PDFFont;
  readonly bold: PDFFont;
  readonly rgb: PdfRgbFactory;
}

interface DocumentGroup {
  readonly document: DocumentRef;
  readonly annotations: readonly Annotation[];
}

const PAGE_SIZES = {
  A4: { width: 595.28, height: 841.89 },
  Letter: { width: 612, height: 792 },
} as const;

const COLOR_HEX: Record<AnnotationColor, readonly [number, number, number]> = {
  yellow: [255, 214, 102],
  red: [255, 107, 107],
  green: [81, 207, 102],
  blue: [77, 171, 247],
  orange: [255, 169, 77],
  purple: [177, 151, 252],
};

const TEXT_COLOR = { r: 0.12, g: 0.13, b: 0.15 };
const MUTED_COLOR = { r: 0.38, g: 0.41, b: 0.45 };
const BORDER_COLOR = { r: 0.82, g: 0.84, b: 0.87 };
const MAX_QUOTE_CHARS = 1500;

export async function exportAnnotationsPdf(
  annotations: readonly Annotation[],
  documents: readonly DocumentRef[],
  options: PdfExportOptions = {},
): Promise<Uint8Array> {
  // Decision: keep a plain dynamic bare import so Vite/Rollup bundles pdf-lib into an on-demand options chunk while preserving lazy loading for future non-options imports.
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  // Decision: A4 is the default because it is the most common non-US export target.
  const pageSize = PAGE_SIZES[options.pageSize ?? 'A4'];
  const page = pdf.addPage([pageSize.width, pageSize.height]);
  const state: DrawState = {
    pdf,
    page,
    y: pageSize.height - 48,
    width: pageSize.width,
    height: pageSize.height,
    // Decision: 48pt margins balance browser-extension readability with printable whitespace.
    margin: 48,
    // Decision: 11pt body text, 18pt document headings, and 14pt cover subheads preserve hierarchy without wasting pages.
    bodySize: 11,
    h1Size: 18,
    h2Size: 14,
    // Decision: 14×14pt swatches are large enough to identify FR-003 colors in print.
    swatchSize: 14,
    regular,
    bold,
    rgb,
  };

  drawCover(state, {
    title: options.title ?? 'Annotaur annotations export',
    generatedAt: Date.now(),
    annotationCount: annotations.length,
    documentCount: documents.length,
    includeMetadata: options.includeMetadata ?? true,
  });

  const groups = groupByDocument(annotations, documents);
  for (const group of groups) drawDocumentGroup(state, group);

  const bytes = await pdf.save();
  return bytes;
}

const drawCover = (
  state: DrawState,
  input: {
    readonly title: string;
    readonly generatedAt: number;
    readonly annotationCount: number;
    readonly documentCount: number;
    readonly includeMetadata: boolean;
  },
): void => {
  state.y = state.height - state.margin - 36;
  drawTextLine(state, input.title, state.bold, 24, TEXT_COLOR);
  state.y -= 10;
  drawTextLine(
    state,
    `Generated ${new Date(input.generatedAt).toISOString()}`,
    state.regular,
    11,
    MUTED_COLOR,
  );
  if (input.includeMetadata) {
    state.y -= 24;
    drawTextLine(
      state,
      `${input.annotationCount} annotations across ${input.documentCount} documents`,
      state.bold,
      state.h2Size,
      TEXT_COLOR,
    );
  }
  state.y -= 42;
};

const drawDocumentGroup = (state: DrawState, group: DocumentGroup): void => {
  ensureSpace(state, 86);
  drawRule(state);
  state.y -= 18;
  drawTextLine(
    state,
    group.document.title || 'Untitled document',
    state.bold,
    state.h1Size,
    TEXT_COLOR,
  );
  drawWrappedText(
    state,
    group.document.url,
    state.regular,
    9,
    MUTED_COLOR,
    state.width - state.margin * 2,
  );
  state.y -= 12;
  for (const annotation of group.annotations) drawAnnotation(state, annotation);
};

const drawAnnotation = (state: DrawState, annotation: Annotation): void => {
  ensureSpace(state, 118);
  const startY = state.y;
  const swatchColor = colorFor(state, annotation.color);
  state.page.drawRectangle({
    x: state.margin,
    y: state.y - state.swatchSize + 2,
    width: state.swatchSize,
    height: state.swatchSize,
    color: swatchColor,
    borderColor: state.rgb(BORDER_COLOR.r, BORDER_COLOR.g, BORDER_COLOR.b),
    borderWidth: 0.5,
  });

  const marker = annotation.favorite ? '* ' : '';
  const heading = `${marker}${annotation.kind === 'note' ? 'Note' : 'Highlight'} · ${annotation.color}`;
  drawTextAt(state, heading, state.margin + 22, state.y, state.bold, state.bodySize, TEXT_COLOR);
  state.y -= 20;

  const quote = truncateQuote(annotation.selectedText);
  drawWrappedText(
    state,
    quote,
    state.regular,
    state.bodySize,
    TEXT_COLOR,
    state.width - state.margin * 2 - 16,
    {
      x: state.margin + 16,
    },
  );

  if (annotation.note.trim().length > 0) {
    state.y -= 4;
    drawWrappedText(
      state,
      `Note: ${annotation.note}`,
      state.regular,
      state.bodySize,
      TEXT_COLOR,
      state.width - state.margin * 2 - 16,
      {
        x: state.margin + 16,
      },
    );
  }

  if (annotation.tags.length > 0) {
    state.y -= 6;
    drawTags(state, annotation.tags.map(String));
  }

  state.y -= 4;
  drawTextAt(
    state,
    annotation.createdAt,
    state.margin + 16,
    state.y,
    state.regular,
    9,
    MUTED_COLOR,
  );
  state.y -= 20;
  if (startY - state.y < 54) state.y = startY - 54;
};

const drawTags = (state: DrawState, tags: readonly string[]): void => {
  let x = state.margin + 16;
  const maxX = state.width - state.margin;
  for (const tag of tags) {
    const label = `#${tag}`;
    const width = state.regular.widthOfTextAtSize(label, 9) + 12;
    if (x + width > maxX) {
      state.y -= 18;
      x = state.margin + 16;
    }
    ensureSpace(state, 26);
    state.page.drawRectangle({
      x,
      y: state.y - 12,
      width,
      height: 15,
      color: state.rgb(0.93, 0.95, 0.98),
      borderColor: state.rgb(BORDER_COLOR.r, BORDER_COLOR.g, BORDER_COLOR.b),
      borderWidth: 0.5,
    });
    drawTextAt(state, label, x + 6, state.y - 8, state.regular, 9, TEXT_COLOR);
    x += width + 6;
  }
  state.y -= 18;
};

const groupByDocument = (
  annotations: readonly Annotation[],
  documents: readonly DocumentRef[],
): readonly DocumentGroup[] => {
  const docById = new Map(documents.map((document) => [document.id, document]));
  const grouped = new Map<DocumentId, Annotation[]>();
  for (const annotation of annotations) {
    const key = annotation.documentId;
    grouped.set(key, [...(grouped.get(key) ?? []), annotation]);
  }
  return [...grouped.entries()].map(([documentId, items]) => ({
    document:
      docById.get(documentId) ??
      ({
        id: documentId,
        url: `annotaur://missing/${documentId}`,
        canonicalUrl: `annotaur://missing/${documentId}`,
        title: `Document ${documentId}`,
        createdAt: items[0]?.createdAt ?? new Date(0).toISOString(),
        updatedAt: items[0]?.updatedAt ?? new Date(0).toISOString(),
      } as DocumentRef),
    annotations: items,
  }));
};

const drawWrappedText = (
  state: DrawState,
  text: string,
  font: PDFFont,
  size: number,
  color: typeof TEXT_COLOR,
  maxWidth: number,
  options: { readonly x?: number } = {},
): void => {
  const lineHeight = size * 1.35;
  const lines = wrapText(text, font, size, maxWidth);
  for (const line of lines) {
    ensureSpace(state, lineHeight + 8);
    drawTextAt(state, line, options.x ?? state.margin, state.y, font, size, color);
    state.y -= lineHeight;
  }
};

const wrapText = (
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): readonly string[] => {
  const paragraphs = text.replace(/\r\n?/gu, '\n').split('\n');
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().length === 0 ? [''] : paragraph.split(/\s+/u);
    let line = '';
    for (const word of words) {
      const candidate = line.length === 0 ? word : `${line} ${word}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line.length > 0) lines.push(line);
      line = fitLongWord(word, font, size, maxWidth);
    }
    lines.push(line);
  }
  return lines;
};

const fitLongWord = (word: string, font: PDFFont, size: number, maxWidth: number): string => {
  if (font.widthOfTextAtSize(word, size) <= maxWidth) return word;
  let fitted = '';
  for (const character of word) {
    const candidate = `${fitted}${character}`;
    if (font.widthOfTextAtSize(`${candidate}…`, size) > maxWidth) break;
    fitted = candidate;
  }
  return `${fitted}…`;
};

const drawTextLine = (
  state: DrawState,
  text: string,
  font: PDFFont,
  size: number,
  color: typeof TEXT_COLOR,
): void => {
  ensureSpace(state, size * 1.6);
  drawTextAt(state, text, state.margin, state.y, font, size, color);
  state.y -= size * 1.4;
};

const drawTextAt = (
  state: DrawState,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color: typeof TEXT_COLOR,
): void => {
  state.page.drawText(sanitizePdfText(text), {
    x,
    y,
    size,
    font,
    color: state.rgb(color.r, color.g, color.b),
  });
};

const ensureSpace = (state: DrawState, needed: number): void => {
  if (state.y >= state.margin + needed) return;
  state.page = state.pdf.addPage([state.width, state.height]);
  state.y = state.height - state.margin;
};

const drawRule = (state: DrawState): void => {
  state.page.drawLine({
    start: { x: state.margin, y: state.y },
    end: { x: state.width - state.margin, y: state.y },
    thickness: 0.75,
    color: state.rgb(BORDER_COLOR.r, BORDER_COLOR.g, BORDER_COLOR.b),
  });
};

const colorFor = (state: DrawState, color: AnnotationColor): RGB => {
  const [r, g, b] = COLOR_HEX[color];
  return state.rgb(r / 255, g / 255, b / 255);
};

const truncateQuote = (text: string): string =>
  text.length > MAX_QUOTE_CHARS ? `${text.slice(0, MAX_QUOTE_CHARS - 1)}…` : text;

const sanitizePdfText = (text: string): string =>
  [...text].filter((character) => isPrintablePdfCharacter(character)).join('');

const isPrintablePdfCharacter = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;
  return code >= 32 && code !== 127;
};

export const pdfExportPaletteColors: readonly AnnotationColor[] = ANNOTATION_COLORS;
