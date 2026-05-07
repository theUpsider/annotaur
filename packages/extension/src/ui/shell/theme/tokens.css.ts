// @requirement FR-003 NFR-001

import {
  annotationColorTokens,
  colorTokens,
  motionTokens,
  radiusTokens,
  shadowTokens,
  spacingTokens,
  typographyTokens,
  type AnnotationColorName,
  type ColorMode,
} from './tokens.js';

const kebab = (value: string): string =>
  value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const px = (value: number): string => `${value}px`;

const colorVariables = (mode: ColorMode): string =>
  Object.entries(colorTokens[mode])
    .map(([key, value]) => `  --ann-color-${kebab(key)}: ${value};`)
    .join('\n');

const annotationVariables = (mode: ColorMode): string =>
  (Object.keys(annotationColorTokens[mode]) as AnnotationColorName[])
    .flatMap((color) => {
      const values = annotationColorTokens[mode][color];
      return [
        `  --ann-accent-${color}-bg: ${values.bg};`,
        `  --ann-accent-${color}-text: ${values.text};`,
        `  --ann-accent-${color}-border: ${values.border};`,
      ];
    })
    .join('\n');

const baseVariables = (): string => {
  const spacing = Object.entries(spacingTokens).map(
    ([key, value]) => `  --ann-space-${key}: ${px(value)};`,
  );
  const typeSizes = Object.entries(typographyTokens.sizes).map(
    ([key, value]) => `  --ann-font-size-${key}: ${px(value)};`,
  );
  const typeWeights = Object.entries(typographyTokens.weights).map(
    ([key, value]) => `  --ann-font-weight-${key}: ${value};`,
  );
  const lineHeights = Object.entries(typographyTokens.lineHeight).map(
    ([key, value]) => `  --ann-line-height-${key}: ${value};`,
  );
  const radius = Object.entries(radiusTokens).map(
    ([key, value]) => `  --ann-radius-${key}: ${px(value)};`,
  );
  const shadows = Object.entries(shadowTokens).map(
    ([key, value]) => `  --ann-shadow-${key}: ${value};`,
  );
  const motion = [
    `  --ann-motion-fast: ${motionTokens.fast}ms;`,
    `  --ann-motion-normal: ${motionTokens.normal}ms;`,
    `  --ann-motion-slow: ${motionTokens.slow}ms;`,
    `  --ann-easing-standard: ${motionTokens.easing.standard};`,
    `  --ann-easing-emphasized: ${motionTokens.easing.emphasized};`,
  ];

  return [
    `  --ann-font-family: ${typographyTokens.family};`,
    ...spacing,
    ...typeSizes,
    ...typeWeights,
    ...lineHeights,
    ...radius,
    ...shadows,
    ...motion,
  ].join('\n');
};

const modeBlock = (mode: ColorMode): string =>
  [colorVariables(mode), annotationVariables(mode)].filter(Boolean).join('\n');

export function tokensToCss(): string {
  const light = modeBlock('light');
  const dark = modeBlock('dark');

  return `:root {
${baseVariables()}
${light}
  color-scheme: light;
}

[data-annotaur-theme="dark"]:root,
:root[data-annotaur-theme="dark"] {
${dark}
  color-scheme: dark;
}

[data-annotaur-theme="light"]:root,
:root[data-annotaur-theme="light"] {
${light}
  color-scheme: light;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-annotaur-theme="light"]) {
${dark}
    color-scheme: dark;
  }
}
`;
}
