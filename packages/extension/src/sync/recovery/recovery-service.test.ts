import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  documentId,
  iso8601,
  tagId,
  type Annotation,
  type DocumentRef,
  type Tag,
} from '@shared/index.js';

import { makeAnnotation, resetDatabase } from '../../../tests/unit/storage/helpers.js';
import { RecoveryStore } from './recovery-store.js';
import { RecoveryService } from './recovery-service.js';

describe('recovery service', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);
  it('snapshotNow captures annotations documents and tags', async () => {
    /** @requirement FR-176 */
    const harness = createHarness();
    const snapshot = await harness.service.snapshotNow('manual');
    expect(snapshot.annotations).toHaveLength(2);
    expect(snapshot.documents).toHaveLength(1);
    expect(snapshot.tags).toHaveLength(1);
  });

  it('restore merge imports without clearing existing stores', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    const snapshot = await harness.service.snapshotNow('manual');
    const result = await harness.service.restore(snapshot.id, 'merge');
    expect(result.restored).toBe(2);
    expect(harness.annotationsRepo.clear).not.toHaveBeenCalled();
  });

  it('restore replace clears documents tags settings and annotations first', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    const snapshot = await harness.service.snapshotNow('manual');
    await harness.service.restore(snapshot.id, 'replace');
    expect(harness.annotationsRepo.clear).toHaveBeenCalledTimes(1);
    expect(harness.documentsRepo.clear).toHaveBeenCalledTimes(1);
    expect(harness.tagsRepo.clear).toHaveBeenCalledTimes(1);
    expect(harness.settingsStore.clear).toHaveBeenCalledTimes(1);
  });

  it('restoreLatest restores the newest snapshot', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    await harness.service.snapshotNow('manual');
    harness.annotationsRepo.annotations = [makeAnnotation(3)];
    await harness.service.snapshotNow('pre-push');
    expect(await harness.service.restoreLatest('merge')).toEqual({ restored: 1 });
  });

  it('restoreLatest helpers choose merge and replace modes', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    await harness.service.snapshotNow('manual');
    await expect(harness.service.restoreLatestMerge()).resolves.toEqual({ restored: 2 });
    await expect(harness.service.restoreLatestReplace()).resolves.toEqual({ restored: 2 });
  });

  it('restore missing snapshot is idempotent', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    await expect(harness.service.restore('missing', 'merge')).resolves.toEqual({ restored: 0 });
  });

  it('list, latest, summaries, and count expose snapshot metadata', async () => {
    /** @requirement FR-177 NFR-078 */
    const harness = createHarness();
    await harness.service.snapshotNow('manual');
    expect(await harness.service.count()).toBe(1);
    expect((await harness.service.latest())?.reason).toBe('manual');
    expect((await harness.service.summaries())[0]?.annotationCount).toBe(2);
    expect((await harness.service.latestSummary())?.documentCount).toBe(1);
  });

  it('delete emits changed only when a snapshot existed', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    const snapshot = await harness.service.snapshotNow('manual');
    await harness.service.delete('missing');
    await harness.service.delete(snapshot.id);
    expect(harness.emitChanged).toHaveBeenLastCalledWith(0);
  });

  it('clear and prune maintain the bounded store', async () => {
    /** @requirement NFR-078 */
    const harness = createHarness(2);
    await harness.service.snapshotNow('manual');
    await harness.service.snapshotNow('manual');
    await harness.service.snapshotNow('manual');
    await expect(harness.service.prune()).resolves.toEqual([]);
    await harness.service.clear();
    expect(await harness.service.hasSnapshots()).toBe(false);
  });

  it('snapshotSizeEstimate and canRestore are computed from current repos', async () => {
    /** @requirement FR-176 NFR-078 */
    const harness = createHarness();
    const snapshot = await harness.service.snapshotNow('manual');
    expect(await harness.service.snapshotSizeEstimate()).toBeGreaterThan(0);
    expect(await harness.service.canRestore(snapshot.id)).toBe(true);
  });

  it('history-facing bulkImport receives user origin once per restore', async () => {
    /** @requirement FR-177 */
    const harness = createHarness();
    const snapshot = await harness.service.snapshotNow('manual');
    await harness.service.restore(snapshot.id, 'merge');
    expect(harness.annotationsService.bulkImport).toHaveBeenCalledTimes(1);
    expect(harness.annotationsService.bulkImport).toHaveBeenCalledWith(snapshot.annotations, {
      origin: 'user',
    });
  });
});

const createHarness = (capacity = 5) => {
  const annotationsService = {
    imported: new Map<Annotation['id'], Annotation>(),
    bulkImport: vi.fn(async (rows: readonly Annotation[]) => {
      rows.forEach((row) => annotationsService.imported.set(row.id, row));
      return { imported: rows.length };
    }),
  };
  const annotationsRepo = {
    annotations: [makeAnnotation(1), makeAnnotation(2)] as readonly Annotation[],
    listAll: vi.fn(async () => annotationsRepo.annotations),
    clear: vi.fn(async () => undefined),
  };
  const documentsRepo = {
    documents: [doc(1)] as readonly DocumentRef[],
    put: vi.fn(async () => undefined),
    listAll: vi.fn(async () => documentsRepo.documents),
    clear: vi.fn(async () => undefined),
  };
  const tagsRepo = {
    tags: [tag(1)] as readonly Tag[],
    upsert: vi.fn(async (row: Tag) => row),
    list: vi.fn(async () => tagsRepo.tags),
    clear: vi.fn(async () => undefined),
  };
  const settingsStore = { clear: vi.fn(async () => undefined), set: vi.fn(async () => undefined) };
  const emitChanged = vi.fn(async () => undefined);
  let now = 0;
  const service = new RecoveryService({
    annotationsRepo,
    documentsRepo,
    tagsRepo,
    annotationsService,
    settingsStore,
    store: new RecoveryStore(undefined, capacity, () => {
      now += 1;
      return now;
    }),
    emitChanged,
  });
  return {
    service,
    annotationsRepo,
    documentsRepo,
    tagsRepo,
    annotationsService,
    settingsStore,
    emitChanged,
  };
};

const doc = (index: number): DocumentRef => ({
  id: documentId(`doc_${index}`),
  url: `https://${index}.example`,
  canonicalUrl: `https://${index}.example`,
  title: `Document ${index}`,
  createdAt: iso8601('2026-05-06T00:00:00.000Z'),
  updatedAt: iso8601('2026-05-06T00:00:00.000Z'),
});
const tag = (index: number): Tag => ({
  id: tagId(`tag_${index}`),
  name: `tag-${index}`,
  createdAt: iso8601('2026-05-06T00:00:00.000Z'),
});
