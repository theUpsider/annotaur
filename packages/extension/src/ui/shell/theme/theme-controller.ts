// @requirement NFR-001

export type ThemeMode = 'system' | 'light' | 'dark';
export type ThemeChangeListener = (mode: ThemeMode, root: HTMLElement) => void;

export class ThemeController {
  #mode: ThemeMode = 'system';
  #listeners = new Set<ThemeChangeListener>();

  get mode(): ThemeMode {
    return this.#mode;
  }

  apply(mode: ThemeMode, root: HTMLElement = document.documentElement): void {
    if (mode === 'system') {
      root.removeAttribute('data-annotaur-theme');
    } else {
      root.setAttribute('data-annotaur-theme', mode);
    }

    if (this.#mode === mode) {
      return;
    }

    this.#mode = mode;
    this.#listeners.forEach((listener) => listener(mode, root));
  }

  onChange(listener: ThemeChangeListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  reset(root: HTMLElement = document.documentElement): void {
    this.apply('system', root);
  }
}
