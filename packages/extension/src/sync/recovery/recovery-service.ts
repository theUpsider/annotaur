// @requirement FR-176 FR-177

import type { Annotation, DocumentRef, Tag } from '@shared/index.js';

import { computeSnapshotSize, RecoveryStore } from './recovery-store.js';
import {
  summarizeRecoverySnapshot,
  type RecoveryRestoreMode,
  type RecoverySnapshot,
  type RecoverySnapshotReason,
  type RecoverySnapshotSummary,
} from './types.js';

export interface RecoveryServiceDeps {
  readonly annotationsRepo: {
    listAll(options?: { readonly includeDeleted?: boolean }): Promise<readonly Annotation[]>;
    clear?(): Promise<void>;
  };
  readonly documentsRepo: {
    listAll(): Promise<readonly DocumentRef[]>;
    put(document: DocumentRef): Promise<void>;
    clear?(): Promise<void>;
  };
  readonly tagsRepo: {
    list(): Promise<readonly Tag[]>;
    upsert(tag: Tag): Promise<Tag>;
    clear?(): Promise<void>;
  };
  readonly annotationsService: {
    bulkImport(
      annotations: readonly Annotation[],
      options?: { readonly origin?: 'user' | 'sync' | 'undo' | 'redo' },
    ): Promise<{ readonly imported: number }>;
  };
  readonly store?: RecoveryStore;
  readonly settingsStore?: {
    get?(): Promise<Record<string, unknown>> | Record<string, unknown>;
    set(settings: Record<string, unknown>): Promise<void> | void;
    merge?(settings: Record<string, unknown>): Promise<void> | void;
    clear?(): Promise<void> | void;
  };
  readonly emitChanged?: (count: number) => void | Promise<void>;
}

export class RecoveryService {
  readonly #store: RecoveryStore;

  constructor(private readonly deps: RecoveryServiceDeps) {
    this.#store = deps.store ?? new RecoveryStore();
  }

  async snapshotNow(reason: RecoverySnapshotReason): Promise<RecoverySnapshot> {
    const [annotations, documents, tags] = await Promise.all([
      this.deps.annotationsRepo.listAll({ includeDeleted: true }),
      this.deps.documentsRepo.listAll(),
      this.deps.tagsRepo.list(),
    ]);
    const input = { reason, annotations, documents, tags };
    const snapshot = await this.#store.record({ ...input, sizeBytes: computeSnapshotSize(input) });
    await this.emitChanged();
    return snapshot;
  }

  async restore(
    snapshotId: string,
    mode: RecoveryRestoreMode,
  ): Promise<{ readonly restored: number }> {
    const snapshot = await this.#store.get(snapshotId);
    if (snapshot === null) return { restored: 0 };
    if (mode === 'replace') {
      await this.clearAnnotations();
      if (this.deps.documentsRepo.clear !== undefined) await this.deps.documentsRepo.clear();
      if (this.deps.tagsRepo.clear !== undefined) await this.deps.tagsRepo.clear();
      await this.deps.settingsStore?.clear?.();
    }
    for (const document of snapshot.documents) await this.deps.documentsRepo.put(document);
    for (const tag of snapshot.tags) await this.deps.tagsRepo.upsert(tag);
    const result = await this.deps.annotationsService.bulkImport(snapshot.annotations, {
      origin: 'user',
    });
    return { restored: result.imported };
  }

  async restoreLatest(mode: RecoveryRestoreMode): Promise<{ readonly restored: number }> {
    const latest = (await this.#store.list())[0];
    return latest === undefined ? { restored: 0 } : this.restore(latest.id, mode);
  }

  async restoreLatestMerge(): Promise<{ readonly restored: number }> {
    return this.restoreLatest('merge');
  }

  async restoreLatestReplace(): Promise<{ readonly restored: number }> {
    return this.restoreLatest('replace');
  }

  async list(): Promise<readonly RecoverySnapshot[]> {
    return this.#store.list();
  }

  async summaries(): Promise<readonly RecoverySnapshotSummary[]> {
    return (await this.list()).map(summarizeRecoverySnapshot);
  }

  async latest(): Promise<RecoverySnapshot | null> {
    return this.#store.latest();
  }

  async latestSummary(): Promise<RecoverySnapshotSummary | null> {
    const latest = await this.latest();
    return latest === null ? null : summarizeRecoverySnapshot(latest);
  }

  async delete(id: string): Promise<{ readonly ok: boolean }> {
    const ok = await this.#store.delete(id);
    if (ok) await this.emitChanged();
    return { ok };
  }

  async clear(): Promise<void> {
    await this.#store.clear();
    await this.emitChanged();
  }

  async prune(): Promise<readonly string[]> {
    const deleted = await this.#store.enforceCapacity();
    if (deleted.length > 0) await this.emitChanged();
    return deleted;
  }

  async count(): Promise<number> {
    return this.#store.count();
  }

  async hasSnapshots(): Promise<boolean> {
    return (await this.count()) > 0;
  }

  async snapshotSizeEstimate(): Promise<number> {
    const [annotations, documents, tags] = await Promise.all([
      this.deps.annotationsRepo.listAll({ includeDeleted: true }),
      this.deps.documentsRepo.listAll(),
      this.deps.tagsRepo.list(),
    ]);
    return computeSnapshotSize({ annotations, documents, tags });
  }

  async canRestore(snapshotId: string): Promise<boolean> {
    return this.#store.has(snapshotId);
  }

  private async emitChanged(): Promise<void> {
    if (this.deps.emitChanged === undefined) return;
    const count = (await this.#store.list()).length;
    await this.deps.emitChanged(count);
  }

  private async clearAnnotations(): Promise<void> {
    if (this.deps.annotationsRepo.clear !== undefined) await this.deps.annotationsRepo.clear();
  }
}
