// @requirement FR-064 A11Y-001 A11Y-002

import type {
  Annotation,
  AnnotationId,
  BackgroundRequest,
  BackgroundResponse,
  DocumentId,
  DocumentRef,
} from '@shared/index.js';

import type { PopupStore } from '../data/popup-store.js';

type BackgroundRequestInput = BackgroundRequest extends infer Request
  ? Request extends BackgroundRequest
    ? Omit<Request, 'requestId'>
    : never
  : never;

interface SearchClientLike {
  send(request: BackgroundRequestInput): Promise<BackgroundResponse>;
}

interface SearchResult {
  readonly annotation: Annotation;
  readonly document: DocumentRef | null;
}

interface SearchGroup {
  readonly document: DocumentRef | null;
  readonly annotations: readonly Annotation[];
}

export class PpGlobalSearch extends HTMLElement {
  #store: PopupStore | null = null;
  #client: SearchClientLike | null = null;
  #query = '';
  #all: readonly Annotation[] = [];
  #documents: readonly DocumentRef[] = [];
  #groups: readonly SearchGroup[] = [];
  #cursor = -1;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #status = 'Type to search across all annotations';

  set store(next: PopupStore | null) {
    this.#store = next;
    this.client = next?.client ?? null;
  }

  set client(next: SearchClientLike | null) {
    this.#client = next;
    if (this.isConnected) void this.#load();
  }

  connectedCallback(): void {
    if (this.shadowRoot === null) this.attachShadow({ mode: 'open' });
    this.#render();
    void this.#load();
  }

  disconnectedCallback(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
  }

  async #load(): Promise<void> {
    if (this.#client === null) return;
    const [annotationsResponse, documentsResponse] = await Promise.all([
      this.#client.send({ type: 'annotations.list', allDocuments: true }),
      this.#client.send({ type: 'documents.list' }),
    ]);
    if (
      annotationsResponse.type !== 'annotations.list' ||
      documentsResponse.type !== 'documents.list'
    ) {
      this.#status = 'Search is unavailable.';
      this.#render();
      return;
    }
    this.#all = annotationsResponse.annotations.filter(
      (annotation) => annotation.deletedAt === null,
    );
    this.#documents = documentsResponse.documents;
    this.#runSearch();
  }

  #render(): void {
    if (this.shadowRoot === null) return;
    const results = this.#flatResults();
    this.shadowRoot.innerHTML = `<style>${styles()}</style>
      <section aria-label="Global annotation search">
        <header>
          <ann-button class="back" variant="ghost" size="sm">← Back</ann-button>
          <div><p class="eyebrow">Search archive</p><h2>All annotations</h2></div>
        </header>
        <ann-search-bar autofocus value="${escapeAttr(this.#query)}"></ann-search-bar>
        <div class="live" role="status" aria-live="polite">${escapeHtml(this.#status)}</div>
        ${this.#body(results)}
      </section>`;
    this.#wire(results);
  }

  #body(results: readonly SearchResult[]): string {
    if (this.#query.trim().length === 0) {
      return `<p class="prompt">Type to search across all annotations</p>`;
    }
    if (results.length === 0) {
      return `<p class="prompt">No matches in ${this.#all.length} annotations across ${this.#documents.length} documents.</p>`;
    }
    let index = 0;
    return `<div role="listbox" aria-label="Global annotation search results" class="results">${this.#groups
      .map((group) => {
        const title = group.document?.title ?? 'Unknown document';
        return `<section class="group" aria-label="${escapeAttr(title)}"><h3>${escapeHtml(title)} <span>${group.annotations.length}</span></h3>${group.annotations
          .map((annotation) => {
            const current = index++;
            return resultRow(
              annotation,
              group.document,
              this.#query,
              current,
              current === this.#cursor,
            );
          })
          .join('')}</section>`;
      })
      .join('')}</div>`;
  }

  #wire(results: readonly SearchResult[]): void {
    this.shadowRoot?.querySelector('.back')?.addEventListener('annotaur:button-click', () => {
      this.#store?.actions.showHome();
      this.dispatchEvent(
        new CustomEvent('pp-global-search-back', { bubbles: true, composed: true }),
      );
    });
    const bar = this.shadowRoot?.querySelector<HTMLElement>('ann-search-bar');
    bar?.addEventListener('annotaur:search', (event) => {
      const detail = (event as CustomEvent<{ readonly query: string }>).detail;
      this.#schedule(detail.query);
    });
    bar?.addEventListener('keydown', (event) => {
      if (event instanceof KeyboardEvent) this.#handleKey(event, results.length);
    });
    this.shadowRoot?.querySelectorAll<HTMLElement>('[data-result-id]').forEach((row) => {
      row.addEventListener('click', () => void this.#activate(row.dataset.resultId));
    });
    this.#focusInputSoon();
  }

  #focusInputSoon(): void {
    queueMicrotask(() => {
      const input = this.shadowRoot
        ?.querySelector('ann-search-bar')
        ?.shadowRoot?.querySelector<HTMLElement>('ann-input')
        ?.shadowRoot?.querySelector<HTMLElement>('input');
      input?.focus();
    });
  }

  #schedule(query: string): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    // Decision: global search debounces at 150 ms so popup typing feels instant while avoiding full-list filtering per keystroke.
    this.#timer = setTimeout(() => {
      this.#query = query;
      this.#runSearch();
    }, 150);
  }

  #runSearch(): void {
    const normalized = normalize(this.#query);
    const matches =
      normalized.length === 0
        ? []
        : this.#all.filter((annotation) => matchesText(annotation, normalized));
    // Decision: search filters by text with AND-free substring semantics, then groups by document to preserve webpage context.
    this.#groups = groupByDocument(matches, this.#documents);
    const count = matches.length;
    this.#cursor = count === 0 ? -1 : Math.min(Math.max(this.#cursor, 0), count - 1);
    this.#status =
      normalized.length === 0 ? 'Type to search across all annotations' : `${count} matches`;
    this.#render();
  }

  #handleKey(event: KeyboardEvent, total: number): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.#query = '';
      this.#cursor = -1;
      this.#runSearch();
      return;
    }
    if (total === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.#cursor = (this.#cursor + 1 + total) % total;
      this.#render();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.#cursor = (this.#cursor - 1 + total) % total;
      this.#render();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void this.#activate(this.#flatResults()[this.#cursor]?.annotation.id);
    }
  }

  async #activate(raw: string | undefined): Promise<void> {
    if (raw === undefined || this.#client === null) return;
    await this.#client.send({ type: 'annotation.activate', id: raw as AnnotationId });
    this.dispatchEvent(
      new CustomEvent('pp-global-search-activate', { bubbles: true, composed: true }),
    );
  }

  #flatResults(): readonly SearchResult[] {
    return this.#groups.flatMap((group) =>
      group.annotations.map((annotation) => ({ annotation, document: group.document })),
    );
  }
}

const groupByDocument = (
  annotations: readonly Annotation[],
  documents: readonly DocumentRef[],
): readonly SearchGroup[] => {
  const documentMap = new Map<DocumentId, DocumentRef>(
    documents.map((document) => [document.id, document]),
  );
  const groups = new Map<DocumentId, Annotation[]>();
  for (const annotation of annotations) {
    groups.set(annotation.documentId, [...(groups.get(annotation.documentId) ?? []), annotation]);
  }
  return [...groups.entries()].map(([documentId, grouped]) => ({
    document: documentMap.get(documentId) ?? null,
    annotations: grouped,
  }));
};

const matchesText = (annotation: Annotation, query: string): boolean =>
  normalize(`${annotation.selectedText} ${annotation.note} ${annotation.tags.join(' ')}`).includes(
    query,
  );

const resultRow = (
  annotation: Annotation,
  document: DocumentRef | null,
  query: string,
  index: number,
  selected: boolean,
): string => {
  const text = annotation.selectedText || annotation.note;
  return `<article role="option" aria-selected="${selected}" tabindex="${selected ? '0' : '-1'}" data-index="${index}" data-result-id="${annotation.id}" class="result ${selected ? 'selected' : ''}"><div class="meta"><ann-color-chip color="${annotation.color}"></ann-color-chip><strong>${escapeHtml(document?.title ?? 'Unknown document')}</strong><span class="star" aria-label="${annotation.favorite ? 'Favorite' : 'Not favorite'}">${annotation.favorite ? '★' : '☆'}</span></div><p>${highlight(snippet(text, query), query)}</p><div class="tags">${annotation.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('')}</div></article>`;
};

const snippet = (text: string, query: string): string => {
  // Decision: snippets are capped at 112 characters to show context without pushing groups below the popup fold.
  const normalized = normalize(text);
  const index = normalized.indexOf(normalize(query));
  if (index < 0) return text.length > 112 ? `${text.slice(0, 109)}…` : text;
  const start = Math.max(0, index - 36);
  const end = Math.min(text.length, index + query.length + 72);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
};

const highlight = (text: string, query: string): string => {
  const normalized = normalize(text);
  const needle = normalize(query);
  const index = normalized.indexOf(needle);
  if (needle.length === 0 || index < 0) return escapeHtml(text);
  return `${escapeHtml(text.slice(0, index))}<mark>${escapeHtml(text.slice(index, index + query.length))}</mark>${escapeHtml(text.slice(index + query.length))}`;
};

const normalize = (value: string): string => value.trim().toLocaleLowerCase();
const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const escapeAttr = escapeHtml;

const styles = (): string =>
  `:host{display:block;min-height:0}section{height:100%;display:grid;grid-template-rows:auto auto auto minmax(0,1fr);gap:10px;padding:10px 14px 12px;box-sizing:border-box}header{display:flex;align-items:center;gap:10px}h2{margin:0;font-size:18px;letter-spacing:-.03em}.eyebrow{margin:0;color:var(--ann-color-text-muted);font-size:10px;text-transform:uppercase;letter-spacing:.14em}.live{font-size:12px;color:var(--ann-color-text-muted);min-height:1em}.prompt{align-self:start;margin:16px 0;padding:18px;border:1px dashed var(--ann-color-border);border-radius:16px;background:color-mix(in srgb,var(--ann-color-surface) 72%,transparent);color:var(--ann-color-text-muted);line-height:1.5}.results{min-height:0;overflow:auto;display:grid;gap:12px;padding-right:2px}.group{display:grid;gap:7px}.group h3{position:sticky;top:0;z-index:1;margin:0;display:flex;justify-content:space-between;align-items:center;padding:6px 8px;border-radius:10px;background:color-mix(in srgb,var(--ann-color-surface) 92%,transparent);font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--ann-color-text-muted)}.group h3 span{border-radius:999px;padding:1px 6px;background:var(--ann-color-bg)}.result{display:grid;gap:6px;border:1px solid var(--ann-color-border);border-radius:15px;background:linear-gradient(135deg,color-mix(in srgb,var(--ann-color-surface) 94%,var(--ann-color-primary)),var(--ann-color-bg));padding:10px;cursor:pointer}.result:hover,.result.selected{border-color:var(--ann-color-focus);box-shadow:0 0 0 3px color-mix(in srgb,var(--ann-color-focus) 16%,transparent);outline:0}.meta{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:7px}.meta strong{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.star{color:var(--ann-color-warning)}p{margin:0;font-size:13px;line-height:1.45}mark{border-radius:4px;background:color-mix(in srgb,var(--ann-color-warning) 36%,transparent);color:inherit;padding:0 2px}.tags{display:flex;gap:4px;flex-wrap:wrap}.tags span{border:1px solid var(--ann-color-border);border-radius:999px;padding:1px 6px;color:var(--ann-color-text-muted);font-size:10px}`;

if (customElements.get('pp-global-search') === undefined)
  customElements.define('pp-global-search', PpGlobalSearch);
