// @requirement NFR-001

export type AnnIconName =
  | 'annotate'
  | 'search'
  | 'settings'
  | 'sync'
  | 'plus'
  | 'cross'
  | 'chevron-down'
  | 'check'
  | 'trash'
  | 'edit'
  | 'sun'
  | 'moon'
  | 'system'
  | 'color-yellow'
  | 'color-red'
  | 'color-green'
  | 'color-blue'
  | 'color-orange'
  | 'color-purple'
  | 'info'
  | 'warning'
  | 'error';

const ICON_PATHS: Record<AnnIconName, string> = {
  annotate: '<path d="M5 4h10l4 4v12H5z"/><path d="M14 4v5h5"/><path d="M8 15h7"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.04.04-2.78 2.78-.04-.04A1.8 1.8 0 0 0 15 19.4a1.8 1.8 0 0 0-1 .6V20h-4v-.06a1.8 1.8 0 0 0-1-.54 1.8 1.8 0 0 0-1.98.36l-.04.04-2.78-2.78.04-.04A1.8 1.8 0 0 0 4.6 15a1.8 1.8 0 0 0-.6-1H4v-4h.06a1.8 1.8 0 0 0 .54-1 1.8 1.8 0 0 0-.36-1.98l-.04-.04 2.78-2.78.04.04A1.8 1.8 0 0 0 9 4.6a1.8 1.8 0 0 0 1-.6V4h4v.06a1.8 1.8 0 0 0 1 .54 1.8 1.8 0 0 0 1.98-.36l.04-.04 2.78 2.78-.04.04A1.8 1.8 0 0 0 19.4 9c.22.31.42.64.6 1H20v4h-.06c-.16.36-.34.7-.54 1z"/>',
  sync: '<path d="M20 12a8 8 0 0 1-13.5 5.8"/><path d="M4 12A8 8 0 0 1 17.5 6.2"/><path d="M7 18H3v-4"/><path d="M17 6h4v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  cross: '<path d="M6 6l12 12M18 6 6 18"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13"/>',
  edit: '<path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="m13 7 4 4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 13a8 8 0 1 1-10-10 7 7 0 0 0 10 10z"/>',
  system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  'color-yellow': '<circle cx="12" cy="12" r="8" fill="var(--ann-accent-yellow-bg)"/>',
  'color-red': '<circle cx="12" cy="12" r="8" fill="var(--ann-accent-red-bg)"/>',
  'color-green': '<circle cx="12" cy="12" r="8" fill="var(--ann-accent-green-bg)"/>',
  'color-blue': '<circle cx="12" cy="12" r="8" fill="var(--ann-accent-blue-bg)"/>',
  'color-orange': '<circle cx="12" cy="12" r="8" fill="var(--ann-accent-orange-bg)"/>',
  'color-purple': '<circle cx="12" cy="12" r="8" fill="var(--ann-accent-purple-bg)"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  warning: '<path d="M12 3 2 21h20L12 3z"/><path d="M12 9v5M12 17h.01"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/>',
};

const SIZES = { sm: 14, md: 16, lg: 24 } as const;
const warned = new Set<string>();

export function getAnnIconStyles(): string {
  return `:host{display:inline-flex;width:var(--ann-icon-size,1em);height:var(--ann-icon-size,1em);color:currentColor;vertical-align:-0.125em}svg{display:block;flex:0 0 auto;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;fill:none}circle[fill]{stroke:currentColor;stroke-width:1.5}`;
}

export class AnnIcon extends HTMLElement {
  static observedAttributes = ['name', 'size', 'aria-hidden', 'aria-label'];

  connectedCallback(): void {
    if (this.shadowRoot === null) {
      this.attachShadow({ mode: 'open' });
    }
    this.#render();
  }

  attributeChangedCallback(): void {
    if (this.shadowRoot !== null) {
      this.#render();
    }
  }

  #render(): void {
    const name = this.getAttribute('name') ?? 'info';
    const sizeName = this.getAttribute('size') as keyof typeof SIZES | null;
    const size = SIZES[sizeName ?? 'md'] ?? SIZES.md;
    const label = this.getAttribute('aria-label');
    const path = ICON_PATHS[name as AnnIconName] ?? '';
    if (path === '' && !warned.has(name)) {
      warned.add(name);
      console.warn(`Unknown ann-icon name: ${name}`);
    }
    const aria =
      label === null ? 'aria-hidden="true"' : `role="img" aria-label="${escapeAttr(label)}"`;
    this.shadowRoot!.innerHTML = `<style>${getAnnIconStyles()}</style><svg viewBox="0 0 24 24" width="${size}" height="${size}" ${aria}>${path}</svg>`;
  }
}

const escapeAttr = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export function defineAnnIcon(): void {
  if (customElements.get('ann-icon') === undefined) {
    customElements.define('ann-icon', AnnIcon);
  }
}

defineAnnIcon();
