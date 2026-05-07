import { describe, expect, it } from 'vitest';

import { annotation, documentRef } from '../../../tests/fixtures/messages.js';
import { annotationPath, documentPath } from './paths.js';
import { planSync, type TombstoneRecord } from './change-detection.js';
import type { SyncResourceState } from './state/sync-metadata.js';

const metadata = (patch: Partial<SyncResourceState> = {}): SyncResourceState => ({
  id: annotation.id,
  kind: 'annotation',
  remotePath: annotationPath(annotation.id),
  localUpdatedAt: Date.parse(annotation.updatedAt),
  remoteEtag: 'e1',
  dirty: false,
  ...patch,
});

describe('sync change detection planner', () => {
  it('produces empty plan for empty inputs', () => {
    /** @requirement FR-051 */
    expect(
      planSync({
        localAnnotations: [],
        localDocuments: [],
        localTombstones: [],
        metadata: [],
        remoteManifest: {},
      }),
    ).toEqual({
      toPush: [],
      toPull: [],
      toDeleteRemote: [],
      toDeleteLocal: [],
      conflicts: [],
    });
  });

  it('pushes dirty local when remote is absent', () => {
    /** @requirement FR-052 */
    const state = metadata({ dirty: true });
    const { remoteEtag: _remoteEtag, ...withoutRemote } = state;
    const plan = planSync({
      localAnnotations: [annotation],
      localDocuments: [],
      localTombstones: [],
      metadata: [withoutRemote],
      remoteManifest: {},
    });
    expect(plan.toPush[0]).toMatchObject({ id: annotation.id, ifNoneMatch: '*' });
  });

  it('pushes dirty local when remote etag matches metadata', () => {
    /** @requirement FR-052 */
    const plan = planSync({
      localAnnotations: [annotation],
      localDocuments: [],
      localTombstones: [],
      metadata: [metadata({ dirty: true })],
      remoteManifest: { [annotation.id]: { kind: 'annotation', etag: 'e1', lastModified: 1 } },
    });
    expect(plan.toPush[0]).toMatchObject({ id: annotation.id, ifMatch: 'e1' });
  });

  it('pulls remote when etag differs and local is clean', () => {
    /** @requirement FR-053 */
    const plan = planSync({
      localAnnotations: [annotation],
      localDocuments: [],
      localTombstones: [],
      metadata: [metadata()],
      remoteManifest: { [annotation.id]: { kind: 'annotation', etag: 'e2', lastModified: 2 } },
    });
    expect(plan.toPull[0]).toMatchObject({ id: annotation.id, remoteEtag: 'e2' });
  });

  it('conflicts when remote differs and local is dirty', () => {
    /** @requirement FR-054 */
    const plan = planSync({
      localAnnotations: [annotation],
      localDocuments: [],
      localTombstones: [],
      metadata: [metadata({ dirty: true })],
      remoteManifest: { [annotation.id]: { kind: 'annotation', etag: 'e2', lastModified: 2 } },
    });
    expect(plan.conflicts[0]).toMatchObject({ reason: 'etag-mismatch' });
  });

  it('deletes remote when local tombstone matches metadata etag', () => {
    /** @requirement FR-056 */
    const tombstone: TombstoneRecord = {
      id: annotation.id,
      kind: 'tombstone',
      targetKind: 'annotation',
      deletedAt: 5,
    };
    const plan = planSync({
      localAnnotations: [],
      localDocuments: [],
      localTombstones: [tombstone],
      metadata: [metadata()],
      remoteManifest: { [annotation.id]: { kind: 'annotation', etag: 'e1', lastModified: 1 } },
    });
    expect(plan.toDeleteRemote[0]).toMatchObject({ id: annotation.id, ifMatch: 'e1' });
  });

  it('conflicts when local tombstone sees modified remote', () => {
    /** @requirement FR-056 */
    const tombstone: TombstoneRecord = {
      id: annotation.id,
      kind: 'tombstone',
      targetKind: 'annotation',
      deletedAt: 5,
    };
    const plan = planSync({
      localAnnotations: [],
      localDocuments: [],
      localTombstones: [tombstone],
      metadata: [metadata()],
      remoteManifest: { [annotation.id]: { kind: 'annotation', etag: 'e2', lastModified: 2 } },
    });
    expect(plan.conflicts[0]).toMatchObject({ reason: 'local-deleted-remote-modified' });
  });

  it('deletes local when remote is missing and local is unmodified', () => {
    /** @requirement FR-056 */
    const plan = planSync({
      localAnnotations: [annotation],
      localDocuments: [],
      localTombstones: [],
      metadata: [metadata()],
      remoteManifest: {},
    });
    expect(plan.toDeleteLocal[0]).toMatchObject({ id: annotation.id });
  });

  it('conflicts when remote missing and local modified', () => {
    /** @requirement FR-054 */
    const changed = {
      ...annotation,
      updatedAt: '2026-05-06T00:00:01.000Z' as typeof annotation.updatedAt,
    };
    const plan = planSync({
      localAnnotations: [changed],
      localDocuments: [],
      localTombstones: [],
      metadata: [metadata()],
      remoteManifest: {},
    });
    expect(plan.conflicts[0]).toMatchObject({ reason: 'remote-deleted-local-modified' });
  });

  it('pulls cold remote resources with no metadata', () => {
    /** @requirement FR-053 */
    const plan = planSync({
      localAnnotations: [],
      localDocuments: [],
      localTombstones: [],
      metadata: [],
      remoteManifest: { [annotation.id]: { kind: 'annotation', etag: 'e1', lastModified: 1 } },
    });
    expect(plan.toPull[0]).toMatchObject({ id: annotation.id, kind: 'annotation' });
  });

  it('handles multiple resource kinds interleaved', () => {
    /** @requirement FR-052 FR-053 */
    const docMeta = metadata({
      id: documentRef.id,
      kind: 'document',
      remotePath: documentPath(documentRef.id),
      remoteEtag: 'd1',
    });
    const plan = planSync({
      localAnnotations: [annotation],
      localDocuments: [documentRef],
      localTombstones: [],
      metadata: [metadata({ dirty: true }), docMeta],
      remoteManifest: {
        [annotation.id]: { kind: 'annotation', etag: 'e1', lastModified: 1 },
        [documentRef.id]: { kind: 'document', etag: 'd2', lastModified: 2 },
      },
    });
    expect(plan.toPush).toHaveLength(1);
    expect(plan.toPull).toHaveLength(1);
  });

  it('marks metadata-only entries for local delete cleanup semantics', () => {
    /** @requirement FR-061 */
    const plan = planSync({
      localAnnotations: [],
      localDocuments: [],
      localTombstones: [],
      metadata: [metadata()],
      remoteManifest: {},
    });
    expect(plan.toDeleteLocal[0]).toMatchObject({ id: annotation.id });
  });

  it('pushes new local document with if-none-match', () => {
    /** @requirement FR-052 */
    const plan = planSync({
      localAnnotations: [],
      localDocuments: [documentRef],
      localTombstones: [],
      metadata: [],
      remoteManifest: {},
    });
    expect(plan.toPush[0]).toMatchObject({
      id: documentRef.id,
      kind: 'document',
      ifNoneMatch: '*',
    });
  });

  it('pushes tombstone marker after local deletion', () => {
    /** @requirement FR-056 */
    const tombstone: TombstoneRecord = {
      id: annotation.id,
      kind: 'tombstone',
      targetKind: 'annotation',
      deletedAt: 5,
    };
    const plan = planSync({
      localAnnotations: [],
      localDocuments: [],
      localTombstones: [tombstone],
      metadata: [metadata()],
      remoteManifest: {},
    });
    expect(plan.toPush[0]).toMatchObject({ id: annotation.id, kind: 'tombstone' });
  });
});
