// @requirement NFR-001

export function getAnnEmptyStateStyles(): string {
  return `:host{display:block;font-family:var(--ann-font-family);color:var(--ann-color-text)}.empty{min-block-size:180px;display:grid;place-items:center;text-align:center;padding:var(--ann-space-xl);border:1px dashed var(--ann-color-border);border-radius:var(--ann-radius-lg);background:linear-gradient(135deg,color-mix(in srgb,var(--ann-color-surface) 92%,transparent),color-mix(in srgb,var(--ann-color-primary) 7%,var(--ann-color-surface)))}.stack{display:grid;gap:var(--ann-space-sm);justify-items:center;max-inline-size:280px}.icon{color:var(--ann-color-primary);font-size:28px;line-height:1}.title{font-size:var(--ann-font-size-lg);font-weight:var(--ann-font-weight-bold);letter-spacing:-.01em}.message{font-size:var(--ann-font-size-sm);line-height:var(--ann-line-height-normal);color:var(--ann-color-text-muted)}.cta{margin-top:var(--ann-space-sm)}::slotted([slot='cta']){pointer-events:auto}`;
}

export class AnnEmptyState extends HTMLElement {
  static observedAttributes: string[] = [];
  connectedCallback(): void {
    if (this.shadowRoot === null) {
      this.attachShadow({ mode: 'open' });
    }
    this.#render();
  }
  attributeChangedCallback(): void {
    this.#render();
  }
  #render(): void {
    if (this.shadowRoot === null) {
      return;
    }
    this.shadowRoot.innerHTML = `<style>${getAnnEmptyStateStyles()}</style><section class="empty" part="empty"><div class="stack"><div class="icon" part="icon"><slot name="icon"></slot></div><div class="title" part="title"><slot name="title"></slot></div><div class="message" part="message"><slot name="message"></slot></div><div class="cta" part="cta"><slot name="cta"></slot></div></div></section>`;
  }
}

export function defineAnnEmptyState(): void {
  if (customElements.get('ann-empty-state') === undefined) {
    customElements.define('ann-empty-state', AnnEmptyState);
  }
}
defineAnnEmptyState();
