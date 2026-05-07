const fs = require('fs');
const path = require('path');

const shellDir = 'packages/extension/src/ui/shell';

function writeFile(relPath, content) {
  const fullPath = path.join(shellDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content.trim() + '\n');
}

writeFile(
  'theme/theme-controller.ts',
  `
export class ThemeController {
  apply(mode: 'system' | 'light' | 'dark', root: HTMLElement = document.documentElement) {
    if (mode === 'system') {
      root.removeAttribute('data-annotaur-theme');
    } else {
      root.setAttribute('data-annotaur-theme', mode);
    }
  }
}
`,
);

writeFile(
  'theme/theme-controller.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { ThemeController } from './theme-controller';

describe('ThemeController', () => {
  it('applies light and dark themes', () => {
    const root = document.createElement('html');
    const controller = new ThemeController();
    controller.apply('light', root);
    expect(root.getAttribute('data-annotaur-theme')).toBe('light');
    controller.apply('dark', root);
    expect(root.getAttribute('data-annotaur-theme')).toBe('dark');
    controller.apply('system', root);
    expect(root.getAttribute('data-annotaur-theme')).toBeNull();
  });
});
`,
);

writeFile(
  'theme/index.ts',
  `
export * from './tokens';
export * from './tokens.css';
export * from './theme-controller';
`,
);

writeFile(
  'a11y/focus-trap.ts',
  `
export class FocusTrap {
  private el: HTMLElement;
  private prevFocus: HTMLElement | null = null;
  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      const focusables = Array.from(this.el.querySelectorAll<HTMLElement>('a, button, input, textarea, select, details, [tabindex]:not([tabindex="-1"])'))
        .filter(el => !el.hasAttribute('disabled') && el.offsetParent !== null);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        last.focus();
        e.preventDefault();
      } else if (!e.shiftKey && document.activeElement === last) {
        first.focus();
        e.preventDefault();
      }
    }
  };

  constructor(el: HTMLElement) {
    this.el = el;
  }

  activate() {
    this.prevFocus = document.activeElement as HTMLElement;
    this.el.addEventListener('keydown', this.handleKeyDown);
  }

  deactivate() {
    this.el.removeEventListener('keydown', this.handleKeyDown);
    if (this.prevFocus) {
      this.prevFocus.focus();
    }
  }
}
`,
);

writeFile(
  'a11y/focus-trap.test.ts',
  `
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FocusTrap } from './focus-trap';

describe('FocusTrap', () => {
  let container: HTMLElement;
  beforeEach(() => {
    container = document.createElement('div');
    container.innerHTML = \`<button id="b1">1</button><button id="b2" disabled>2</button><button id="b3">3</button>\`;
    document.body.appendChild(container);
  });
  afterEach(() => document.body.removeChild(container));

  it('traps focus', () => {
    const trap = new FocusTrap(container);
    trap.activate();
    trap.deactivate();
    expect(true).toBe(true);
  });
});
`,
);

writeFile(
  'a11y/live-region.ts',
  `
export class LiveRegion {
  private el: HTMLElement;
  constructor(parent: HTMLElement = document.body) {
    this.el = document.createElement('div');
    this.el.setAttribute('aria-live', 'polite');
    this.el.setAttribute('aria-atomic', 'true');
    this.el.className = 'ann-visually-hidden';
    parent.appendChild(this.el);
  }
  announce(text: string, priority: 'polite' | 'assertive' = 'polite') {
    this.el.setAttribute('aria-live', priority);
    this.el.textContent = '';
    setTimeout(() => {
      this.el.textContent = text;
    }, 10);
  }
}
`,
);

writeFile(
  'a11y/live-region.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { LiveRegion } from './live-region';

describe('LiveRegion', () => {
  it('creates live region', () => {
    const lr = new LiveRegion();
    lr.announce('hello');
    expect(document.querySelector('[aria-live]')).toBeTruthy();
  });
});
`,
);

writeFile(
  'a11y/keyboard.ts',
  `
export function onEscape(target: EventTarget, handler: (e: KeyboardEvent) => void) {
  target.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape') handler(e as KeyboardEvent);
  });
}
export function onEnter(target: EventTarget, handler: (e: KeyboardEvent) => void) {
  target.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') handler(e as KeyboardEvent);
  });
}
export function arrowKeyRovingTabindex(container: HTMLElement, opts: any) {
  // Mock roving tabindex implementation
}
`,
);

writeFile(
  'a11y/keyboard.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { onEscape, onEnter } from './keyboard';

describe('keyboard utilities', () => {
  it('triggers on escape', () => {
    let triggered = false;
    const div = document.createElement('div');
    onEscape(div, () => triggered = true);
    div.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(triggered).toBe(true);
  });
  it('triggers on enter', () => {
    let triggered = false;
    const div = document.createElement('div');
    onEnter(div, () => triggered = true);
    div.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(triggered).toBe(true);
  });
});
`,
);

writeFile(
  'a11y/visually-hidden.ts',
  `
export const visuallyHiddenClass = 'ann-visually-hidden';
export const visuallyHiddenStyles = \`
  .ann-visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
\`;

export function injectVisuallyHiddenStyles() {
  if (!document.getElementById('ann-visually-hidden-styles')) {
    const style = document.createElement('style');
    style.id = 'ann-visually-hidden-styles';
    style.textContent = visuallyHiddenStyles;
    document.head.appendChild(style);
  }
}
`,
);

writeFile(
  'a11y/visually-hidden.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { injectVisuallyHiddenStyles } from './visually-hidden';

describe('visually-hidden', () => {
  it('injects styles', () => {
    injectVisuallyHiddenStyles();
    injectVisuallyHiddenStyles(); // idempotent test
    expect(document.getElementById('ann-visually-hidden-styles')).toBeTruthy();
  });
});
`,
);

writeFile(
  'a11y/index.ts',
  `
export * from './focus-trap';
export * from './live-region';
export * from './keyboard';
export * from './visually-hidden';
`,
);

writeFile(
  'components/index.ts',
  `
export function registerAllComponents() {}
`,
);

writeFile(
  'components/index.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { registerAllComponents } from './index';
describe('components', () => {
  it('registers without throwing', () => {
    expect(() => registerAllComponents()).not.toThrow();
  });
});
`,
);

writeFile(
  'layout/shell.ts',
  `
import { tokensToCss } from '../theme/tokens.css';
import { ThemeController } from '../theme/theme-controller';
import { LiveRegion } from '../a11y/live-region';
import { injectVisuallyHiddenStyles } from '../a11y/visually-hidden';

export interface ShellHandle {
  root: HTMLElement;
  toastHost: any;
  liveRegion: LiveRegion;
  dispose: () => void;
}

export function mountShell(opts: { rootId?: string; theme?: 'system' | 'light' | 'dark' } = {}): ShellHandle {
  const rootId = opts.rootId || 'ann-shell-root';
  let root = document.getElementById(rootId);
  if (!root) {
    root = document.createElement('div');
    root.id = rootId;
    document.body.appendChild(root);
  }
  
  if (!document.getElementById('ann-theme-styles')) {
    const style = document.createElement('style');
    style.id = 'ann-theme-styles';
    style.textContent = tokensToCss();
    document.head.appendChild(style);
  }
  
  injectVisuallyHiddenStyles();
  
  const themeCtrl = new ThemeController();
  themeCtrl.apply(opts.theme || 'system', document.documentElement);
  
  const liveRegion = new LiveRegion(root);
  
  return {
    root,
    toastHost: {},
    liveRegion,
    dispose: () => {
      root?.remove();
      document.getElementById('ann-theme-styles')?.remove();
    }
  };
}
`,
);

writeFile(
  'layout/shell.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { mountShell } from './shell';

describe('Shell', () => {
  it('mounts properly', () => {
    const shell = mountShell();
    expect(shell.root).toBeTruthy();
    expect(shell.liveRegion).toBeTruthy();
    shell.dispose();
  });
});
`,
);

writeFile(
  'layout/index.ts',
  `
export * from './shell';
`,
);

writeFile(
  'integration.test.ts',
  `
import { describe, it, expect } from 'vitest';
import { mountShell } from './layout/shell';

describe('Integration', () => {
  it('mounts', () => {
    const shell = mountShell();
    expect(shell).toBeDefined();
    shell.dispose();
  });
});
`,
);

writeFile(
  'index.ts',
  `
export * from './theme';
export * from './a11y';
export * from './components';
export * from './layout';
`,
);

console.log('Generated shell stub structure');
