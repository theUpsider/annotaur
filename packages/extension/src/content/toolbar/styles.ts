export const toolbarStyles = String.raw`
  :host {
    position: absolute;
    z-index: 2147483646;
    display: none;
    color-scheme: light;
    font-family:
      Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    --annotaur-surface: #111827;
    --annotaur-surface-2: #1f2937;
    --annotaur-border: rgba(255, 255, 255, 0.14);
    --annotaur-text: #f9fafb;
    --annotaur-muted: #d1d5db;
    --annotaur-focus: #93c5fd;
  }

  :host([data-visible="true"]) {
    display: block;
  }

  .shell {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px;
    background: var(--annotaur-surface);
    color: var(--annotaur-text);
    border: 1px solid var(--annotaur-border);
    border-radius: 999px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32), 0 2px 8px rgba(0, 0, 0, 0.2);
  }

  button {
    appearance: none;
    border: 0;
    margin: 0;
    font: inherit;
    cursor: pointer;
  }

  button:focus-visible,
  textarea:focus-visible {
    outline: 2px solid var(--annotaur-focus);
    outline-offset: 2px;
  }

  .color {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    border: 2px solid rgba(255, 255, 255, 0.74);
    box-shadow: inset 0 0 0 1px rgba(17, 24, 39, 0.18);
  }

  .color[data-color="yellow"] { background: #fde047; }
  .color[data-color="red"] { background: #f87171; }
  .color[data-color="green"] { background: #86efac; }
  .color[data-color="blue"] { background: #60a5fa; }
  .color[data-color="orange"] { background: #fb923c; }
  .color[data-color="purple"] { background: #c084fc; }

  .action,
  .close {
    min-width: 32px;
    min-height: 28px;
    padding: 4px 9px;
    color: var(--annotaur-text);
    background: var(--annotaur-surface-2);
    border-radius: 999px;
  }

  .action:hover,
  .close:hover,
  .color:hover {
    filter: brightness(1.08);
  }

  .note-editor {
    display: none;
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    width: 260px;
    padding: 10px;
    border-radius: 14px;
    background: var(--annotaur-surface);
    border: 1px solid var(--annotaur-border);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32);
  }

  .note-editor[data-open="true"] {
    display: grid;
    gap: 8px;
  }

  textarea {
    box-sizing: border-box;
    width: 100%;
    min-height: 86px;
    resize: vertical;
    border: 1px solid var(--annotaur-border);
    border-radius: 10px;
    padding: 8px;
    background: #f9fafb;
    color: #111827;
    font: 13px/1.35 inherit;
  }

  .note-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
`;
