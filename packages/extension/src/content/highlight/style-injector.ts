import { ANNOTATION_COLORS, type AnnotationColor } from '@shared/annotation.js';

export const HIGHLIGHT_STYLE_ID = 'annotaur-highlight-styles';
export const HIGHLIGHT_CLASS = 'annotaur-highlight';
export const HIGHLIGHT_DATA_ATTRIBUTE = 'data-annotation-id';
export const HIGHLIGHT_ORPHAN_CLASS = 'annotaur-highlight-orphan';

export const COLOR_VALUES: Record<AnnotationColor, string> = {
  yellow: '#ffe066',
  red: '#ff8787',
  green: '#69db7c',
  blue: '#74c0fc',
  orange: '#ffa94d',
  purple: '#b197fc',
};

const cssVariable = (color: AnnotationColor): string => `--annotaur-color-${color}`;

const highlightRule = (color: AnnotationColor): string => `
::highlight(annotaur-${color}) {
  background-color: color-mix(in srgb, var(${cssVariable(color)}) 55%, transparent);
}`;

const wrapperRule = (color: AnnotationColor): string => `
.${HIGHLIGHT_CLASS}.annotaur-color-${color} {
  background-color: color-mix(in srgb, var(${cssVariable(color)}) 55%, transparent);
}`;

export const buildHighlightStyles = (): string => {
  const variables = ANNOTATION_COLORS.map(
    (color) => `  ${cssVariable(color)}: ${COLOR_VALUES[color]};`,
  ).join('\n');

  return `:root {
${variables}
  --annotaur-orphan-pattern: repeating-linear-gradient(135deg, transparent 0 4px, rgba(0, 0, 0, 0.18) 4px 8px);
}

${ANNOTATION_COLORS.map(highlightRule).join('\n')}

.${HIGHLIGHT_CLASS} {
  border-radius: 0.12em;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  cursor: pointer;
  color: inherit;
  padding: 0;
  position: relative;
}

${ANNOTATION_COLORS.map(wrapperRule).join('\n')}

/* Decision: fallback overlap uses nested <mark> nodes; the innermost color wins visually. */
.${HIGHLIGHT_CLASS} .${HIGHLIGHT_CLASS} {
  background-image: linear-gradient(rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.18));
}

.${HIGHLIGHT_CLASS}.${HIGHLIGHT_ORPHAN_CLASS} {
  background-image: var(--annotaur-orphan-pattern);
}`;
};

export const injectHighlightStyles = (doc: Document = document): HTMLStyleElement => {
  removeHighlightStyles(doc);
  const style = doc.createElement('style');
  style.id = HIGHLIGHT_STYLE_ID;
  style.textContent = buildHighlightStyles();
  doc.head.append(style);
  return style;
};

export const removeHighlightStyles = (doc: Document = document): void => {
  doc.getElementById(HIGHLIGHT_STYLE_ID)?.remove();
};
