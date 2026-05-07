// @requirement NFR-001

export const VISUALLY_HIDDEN_CSS = `.annotaur-visually-hidden {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0 0 0 0) !important;
  clip-path: inset(50%) !important;
  white-space: nowrap !important;
  border: 0 !important;
}

.annotaur-visually-hidden-focusable:not(:focus):not(:focus-within) {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0 0 0 0) !important;
  clip-path: inset(50%) !important;
  white-space: nowrap !important;
  border: 0 !important;
}`;

export function injectVisuallyHidden(doc: Document = document): void {
  const existing = doc.getElementById('annotaur-visually-hidden');
  if (existing !== null) {
    return;
  }

  const style = doc.createElement('style');
  style.id = 'annotaur-visually-hidden';
  style.textContent = VISUALLY_HIDDEN_CSS;
  doc.head.append(style);
}
