export type DebouncedMutationCallback = (records: readonly MutationRecord[]) => void;

export class DebouncedMutationObserver {
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly pending: MutationRecord[] = [];

  constructor(
    private readonly doc: Document,
    private readonly callback: DebouncedMutationCallback,
    private readonly debounceMs = 200,
  ) {}

  start(): void {
    if (this.observer || !this.doc.body) {
      return;
    }

    this.observer = new this.doc.defaultView!.MutationObserver((records) => {
      this.pending.push(...records);
      this.schedule();
    });
    this.observer.observe(this.doc.body, { childList: true, subtree: true, characterData: true });
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending.length = 0;
  }

  private schedule(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }

    // Decision: 200ms debounce matches W2.2 contract and batches bursty page mutations.
    this.timer = setTimeout(() => {
      this.timer = null;
      const records = this.pending.splice(0);
      if (records.length > 0) {
        this.callback(records);
      }
    }, this.debounceMs);
  }
}
