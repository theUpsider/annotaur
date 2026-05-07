import { describe, expect, it } from 'vitest';

import { computeToolbarPosition } from './positioning.js';

const rect = (top: number, left: number, width: number, height: number) => ({
  top,
  left,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe('computeToolbarPosition', () => {
  it('centers above the selection when there is space', () => {
    const position = computeToolbarPosition(
      rect(100, 100, 80, 20),
      { width: 120, height: 40 },
      {
        width: 800,
        height: 600,
      },
    );

    expect(position).toEqual({ top: 52, left: 80 });
  });

  it('flips below when above would leave the viewport', () => {
    const position = computeToolbarPosition(
      rect(20, 100, 80, 20),
      { width: 120, height: 40 },
      {
        width: 800,
        height: 600,
      },
    );

    expect(position).toEqual({ top: 48, left: 80 });
  });

  it('clamps horizontally and vertically with scroll offsets', () => {
    const position = computeToolbarPosition(
      rect(580, 2, 10, 10),
      { width: 120, height: 40 },
      {
        width: 140,
        height: 100,
        scrollX: 5,
        scrollY: 10,
      },
    );

    expect(position).toEqual({ top: 62, left: 13 });
  });
});
