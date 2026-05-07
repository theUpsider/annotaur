// @requirement FR-059 FR-063

import type { AnnotationColor } from './annotation.js';
import type { Iso8601, TagId } from './ids.js';

export interface Tag {
  readonly id: TagId;
  readonly name: string;
  readonly color?: AnnotationColor;
  readonly createdAt: Iso8601;
}

export const isValidTagName = (name: string): boolean => {
  const trimmed = name.trim();
  return (
    trimmed.length >= 1 &&
    trimmed.length <= 32 &&
    [...trimmed].every((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint !== undefined && codePoint > 0x1f && codePoint !== 0x7f;
    })
  );
};
