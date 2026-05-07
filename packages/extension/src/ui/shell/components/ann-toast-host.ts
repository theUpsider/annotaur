// @requirement NFR-001

import { LiveRegion, type LiveRegionPriority } from '../a11y/live-region.js';
import './ann-toast.js';
import type { AnnToast } from './ann-toast.js';

export interface ToastOptions {
  readonly message: string;
  readonly variant?: 'info' | 'success' | 'warning' | 'error';
  readonly autoDismissMs?: number;
  readonly priority?: LiveRegionPriority;
}
export interface ToastHandle {
  dismiss: () => void;
}
interface QueuedToast {
  readonly options: ToastOptions;
  element?: AnnToast;
}

export function getAnnToastHostStyles(): string {
  return `:host{position:fixed;z-index:2147483647;inset-block-start:var(--ann-space-md,16px);inset-inline-end:var(--ann-space-md,16px);display:grid;gap:var(--ann-space-sm);pointer-events:none}.stack{display:grid;gap:var(--ann-space-sm);justify-items:end}ann-toast{pointer-events:auto}`;
}

export class AnnToastHost extends HTMLElement {
  static observedAttributes: string[] = [];
  readonly liveRegion: LiveRegion;
  #queue: QueuedToast[] = [];
  #visible = new Set<QueuedToast>();
  #stack: HTMLElement | null = null;
  // Decision: cap visible toast count at 5 to prevent notification floods from taking over small panels.
  #maxVisible = 5;

  constructor(liveRegion?: LiveRegion) {
    super();
    this.liveRegion = liveRegion ?? new LiveRegion();
  }
  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
    this.#flush();
  }
  attributeChangedCallback(): void {
    this.#render();
  }
  show(options: ToastOptions): ToastHandle {
    const item: QueuedToast = { options };
    this.#queue.push(item);
    this.liveRegion.announce(options.message, options.priority ?? 'polite');
    this.#flush();
    return { dismiss: () => this.#dismiss(item) };
  }
  #render(): void {
    this.shadowRoot!.innerHTML = `<style>${getAnnToastHostStyles()}</style><div class="stack" aria-live="off"></div>`;
    this.#stack = this.shadowRoot!.querySelector('.stack');
  }
  #flush(): void {
    if (this.#stack === null) return;
    while (this.#visible.size < this.#maxVisible && this.#queue.length > 0) {
      const item = this.#queue.shift()!;
      const toast = document.createElement('ann-toast') as AnnToast;
      toast.textContent = item.options.message;
      toast.setAttribute('variant', item.options.variant ?? 'info');
      toast.setAttribute('auto-dismiss-ms', String(item.options.autoDismissMs ?? 5000));
      toast.addEventListener(
        'annotaur:toast-dismiss',
        () => {
          this.#visible.delete(item);
          this.#flush();
        },
        { once: true },
      );
      item.element = toast;
      this.#visible.add(item);
      this.#stack.append(toast);
    }
  }
  #dismiss(item: QueuedToast): void {
    const queuedIndex = this.#queue.indexOf(item);
    if (queuedIndex >= 0) {
      this.#queue.splice(queuedIndex, 1);
      return;
    }
    item.element?.dismiss();
  }
}

export function defineAnnToastHost(): void {
  if (customElements.get('ann-toast-host') === undefined)
    customElements.define('ann-toast-host', AnnToastHost);
}
defineAnnToastHost();
