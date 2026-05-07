// @requirement FR-003 NFR-001

export const colorTokens = {
  light: {
    bg: '#fbfaf7',
    surface: '#ffffff',
    surfaceRaised: '#fffdfa',
    text: '#1c1a17',
    textMuted: '#5f5a52',
    border: '#d8d1c7',
    borderStrong: '#8a8175',
    primary: '#0f5f5c',
    primaryText: '#ffffff',
    primaryHover: '#0a4d4a',
    danger: '#9f1d26',
    dangerText: '#ffffff',
    focus: '#075985',
    overlay: 'rgba(28, 26, 23, 0.54)',
  },
  dark: {
    bg: '#151716',
    surface: '#202320',
    surfaceRaised: '#292d29',
    text: '#f2eee7',
    textMuted: '#c8beb0',
    border: '#484d46',
    borderStrong: '#8d9488',
    primary: '#7adbd2',
    primaryText: '#082b29',
    primaryHover: '#9be8e1',
    danger: '#ff8a96',
    dangerText: '#3e060b',
    focus: '#8bd3ff',
    overlay: 'rgba(0, 0, 0, 0.66)',
  },
} as const;

export const spacingTokens = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const typographyTokens = {
  family: 'Aptos, ui-sans-serif, "Segoe UI Variable", "Helvetica Neue", Helvetica, sans-serif',
  sizes: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 24,
  },
  weights: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
  },
  lineHeight: {
    tight: 1.2,
    normal: 1.5,
    relaxed: 1.7,
  },
} as const;

export const radiusTokens = {
  none: 0,
  sm: 4,
  md: 8,
  lg: 12,
  full: 9999,
} as const;

export const shadowTokens = {
  sm: '0 1px 2px rgba(28, 26, 23, 0.12)',
  md: '0 8px 24px rgba(28, 26, 23, 0.16)',
  lg: '0 20px 48px rgba(28, 26, 23, 0.22)',
} as const;

export const motionTokens = {
  fast: 150,
  normal: 250,
  slow: 350,
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    emphasized: 'cubic-bezier(0.2, 0, 0, 1.2)',
  },
} as const;

export const annotationColorTokens = {
  light: {
    yellow: { bg: '#fff2a8', text: '#4e3900', border: '#d6a600' },
    red: { bg: '#ffd6d9', text: '#7f1118', border: '#d2414b' },
    green: { bg: '#ccefd7', text: '#164b2b', border: '#36a163' },
    blue: { bg: '#d7e8ff', text: '#143f73', border: '#4387d4' },
    orange: { bg: '#ffe0bf', text: '#713900', border: '#d97706' },
    purple: { bg: '#eadcff', text: '#4b277d', border: '#8b5bd6' },
  },
  dark: {
    yellow: { bg: '#5a4810', text: '#fff4bc', border: '#d7b83f' },
    red: { bg: '#5d171d', text: '#ffdadd', border: '#ff8a94' },
    green: { bg: '#173d28', text: '#d5f8df', border: '#70d995' },
    blue: { bg: '#173858', text: '#dbeeff', border: '#85bdf4' },
    orange: { bg: '#593313', text: '#ffe5c7', border: '#f5a653' },
    purple: { bg: '#3f2a5e', text: '#eee3ff', border: '#b996ff' },
  },
} as const;

export type ColorMode = keyof typeof colorTokens;
export type ColorTokenName = keyof (typeof colorTokens)['light'];
export type SpacingKey = keyof typeof spacingTokens;
export type TypographySizeKey = keyof (typeof typographyTokens)['sizes'];
export type TypographyWeightKey = keyof (typeof typographyTokens)['weights'];
export type RadiusKey = keyof typeof radiusTokens;
export type ShadowKey = keyof typeof shadowTokens;
export type MotionKey = Exclude<keyof typeof motionTokens, 'easing'>;
export type AnnotationColorName = keyof (typeof annotationColorTokens)['light'];
