export type ToolbarRect = Pick<DOMRect, 'top' | 'left' | 'right' | 'bottom' | 'width' | 'height'>;

export type ToolbarSize = {
  readonly width: number;
  readonly height: number;
};

export type ViewportBox = {
  readonly width: number;
  readonly height: number;
  readonly scrollX?: number;
  readonly scrollY?: number;
};

export type ToolbarPosition = {
  readonly top: number;
  readonly left: number;
};

const EDGE_PADDING = 8;
const SELECTION_GAP = 8;

export const computeToolbarPosition = (
  selectionRect: ToolbarRect,
  toolbarSize: ToolbarSize,
  viewport: ViewportBox,
): ToolbarPosition => {
  const scrollX = viewport.scrollX ?? 0;
  const scrollY = viewport.scrollY ?? 0;
  const centeredLeft = selectionRect.left + selectionRect.width / 2 - toolbarSize.width / 2;
  const maxLeft = Math.max(EDGE_PADDING, viewport.width - toolbarSize.width - EDGE_PADDING);
  const left = clamp(centeredLeft, EDGE_PADDING, maxLeft) + scrollX;

  const aboveTop = selectionRect.top - toolbarSize.height - SELECTION_GAP;
  const belowTop = selectionRect.bottom + SELECTION_GAP;
  // Decision: prefer above selection like Hypothesis; flip below when it would collide with viewport top.
  const viewportTop = aboveTop >= EDGE_PADDING ? aboveTop : belowTop;
  const maxTop = Math.max(EDGE_PADDING, viewport.height - toolbarSize.height - EDGE_PADDING);
  const top = clamp(viewportTop, EDGE_PADDING, maxTop) + scrollY;

  return { top, left };
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);
