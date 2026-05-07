// @requirement NFR-001

import { injectVisuallyHidden } from '../a11y/visually-hidden.js';
import { LiveRegion } from '../a11y/live-region.js';
import { AnnToastHost } from '../components/ann-toast-host.js';
import { registerAllComponents } from '../components/index.js';
import { ThemeController, type ThemeMode } from '../theme/theme-controller.js';
import { tokensToCss } from '../theme/tokens.css.js';

export interface MountShellOptions {
  readonly rootId?: string;
  readonly theme?: ThemeMode;
  readonly container?: HTMLElement;
}

export interface ShellHandle {
  readonly root: HTMLElement;
  readonly themeController: ThemeController;
  readonly toastHost: AnnToastHost;
  readonly liveRegion: LiveRegion;
  dispose(): void;
}

const ensureTokens = (doc: Document): HTMLStyleElement => {
  const existing = doc.getElementById('annotaur-tokens');
  if (existing instanceof HTMLStyleElement) {
    return existing;
  }
  const style = doc.createElement('style');
  style.id = 'annotaur-tokens';
  style.textContent = tokensToCss();
  doc.head.append(style);
  return style;
};

const ensureRoot = (doc: Document, container: HTMLElement, rootId: string): HTMLElement => {
  const existing = doc.getElementById(rootId);
  if (existing instanceof HTMLElement) {
    return existing;
  }
  const root = doc.createElement('main');
  root.id = rootId;
  root.setAttribute('data-annotaur-shell-root', '');
  root.style.fontFamily = 'var(--ann-font-family)';
  root.style.color = 'var(--ann-color-text)';
  root.style.background = 'var(--ann-color-bg)';
  container.append(root);
  return root;
};

export function mountShell(options: MountShellOptions = {}): ShellHandle {
  const container = options.container ?? document.body;
  const doc = container.ownerDocument;
  const rootId = options.rootId ?? 'annotaur-shell-root';
  const tokens = ensureTokens(doc);
  injectVisuallyHidden(doc);
  registerAllComponents();

  const root = ensureRoot(doc, container, rootId);
  const themeController = new ThemeController();
  themeController.apply(options.theme ?? 'system', doc.documentElement);
  const liveRegion = new LiveRegion(container);
  const toastHost = new AnnToastHost(liveRegion);
  toastHost.setAttribute('data-annotaur-shell-owned', '');
  container.append(toastHost);

  return {
    root,
    themeController,
    toastHost,
    liveRegion,
    dispose() {
      root.remove();
      toastHost.remove();
      liveRegion.dispose();
      tokens.remove();
      doc.getElementById('annotaur-visually-hidden')?.remove();
      doc.documentElement.removeAttribute('data-annotaur-theme');
    },
  };
}
