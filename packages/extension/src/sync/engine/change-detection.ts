// @requirement FR-034 FR-052 FR-053 FR-054 FR-056 FR-061

import type { Annotation, DocumentRef } from '@shared/index.js';

import { annotationPath, documentPath, pathForKind, type RemoteResourceKind } from './paths.js';
import type { ManifestResources } from './serialization/manifest.js';
import type { SyncResourceState } from './state/sync-metadata.js';

export type SyncPlanPayload = Annotation | DocumentRef | TombstoneRecord;

export type TombstoneRecord = {
  readonly id: string;
  readonly kind: 'tombstone';
  readonly targetKind: 'annotation' | 'document';
  readonly deletedAt: number;
};

export type PushPlanItem = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
  readonly localPayload: SyncPlanPayload;
  readonly ifMatch?: string;
  readonly ifNoneMatch?: '*';
};

export type PullPlanItem = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
  readonly remoteEtag: string;
  readonly remotePath: string;
};

export type RemoteDeletePlanItem = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
  readonly remotePath: string;
  readonly ifMatch?: string;
};

export type LocalDeletePlanItem = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
};

export type ConflictPlanItem = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
  readonly localPayload?: SyncPlanPayload;
  readonly remoteEtag: string;
  readonly remotePath: string;
  readonly reason:
    | 'etag-mismatch'
    | 'both-modified'
    | 'remote-deleted-local-modified'
    | 'local-deleted-remote-modified';
};

export type SyncPlan = {
  readonly toPush: PushPlanItem[];
  readonly toPull: PullPlanItem[];
  readonly toDeleteRemote: RemoteDeletePlanItem[];
  readonly toDeleteLocal: LocalDeletePlanItem[];
  readonly conflicts: ConflictPlanItem[];
};

export type PlanSyncInput = {
  readonly localAnnotations: readonly Annotation[];
  readonly localDocuments: readonly DocumentRef[];
  readonly localTombstones: readonly TombstoneRecord[];
  readonly metadata: readonly SyncResourceState[];
  readonly remoteManifest: ManifestResources;
};

type LocalEntry = {
  readonly id: string;
  readonly kind: RemoteResourceKind;
  readonly payload: SyncPlanPayload;
  readonly updatedAt: number;
  readonly path: string;
  readonly locallyDeleted: boolean;
};

export const emptySyncPlan = (): SyncPlan => ({
  toPush: [],
  toPull: [],
  toDeleteRemote: [],
  toDeleteLocal: [],
  conflicts: [],
});

export function planSync(input: PlanSyncInput): SyncPlan {
  const plan = emptySyncPlan();
  const localById = collectLocalEntries(input);
  const metadataById = new Map(input.metadata.map((state) => [state.id, state]));
  const allIds = new Set<string>([
    ...localById.keys(),
    ...metadataById.keys(),
    ...Object.keys(input.remoteManifest),
  ]);

  for (const id of allIds) {
    const local = localById.get(id);
    const metadata = metadataById.get(id);
    const remote = input.remoteManifest[id];
    const kind = local?.kind ?? metadata?.kind ?? remote?.kind ?? 'annotation';
    const remotePath = metadata?.remotePath ?? local?.path ?? pathForKind(kind, id);

    if (local?.locallyDeleted === true) {
      planLocalTombstone(plan, id, local, metadata, remote);
      continue;
    }

    if (local !== undefined && remote === undefined) {
      planLocalOnly(plan, id, local, metadata);
      continue;
    }

    if (local === undefined && remote !== undefined) {
      planRemoteOnly(plan, id, remote.kind, metadata, remote.etag, remotePath);
      continue;
    }

    if (local !== undefined && remote !== undefined) {
      planBothPresent(plan, id, local, metadata, remote.etag, remotePath);
      continue;
    }

    if (local === undefined && remote === undefined && metadata !== undefined) {
      plan.toDeleteLocal.push({ id, kind: metadata.kind });
    }
  }

  return plan;
}

const collectLocalEntries = (input: PlanSyncInput): Map<string, LocalEntry> => {
  const entries = new Map<string, LocalEntry>();
  for (const document of input.localDocuments) {
    entries.set(document.id, {
      id: document.id,
      kind: 'document',
      payload: document,
      updatedAt: Date.parse(document.updatedAt),
      path: documentPath(document.id),
      locallyDeleted: false,
    });
  }
  for (const annotation of input.localAnnotations) {
    entries.set(annotation.id, {
      id: annotation.id,
      kind: 'annotation',
      payload: annotation,
      updatedAt: Date.parse(annotation.updatedAt),
      path: annotationPath(annotation.id),
      locallyDeleted: annotation.deletedAt !== null,
    });
  }
  for (const tombstone of input.localTombstones) {
    entries.set(tombstone.id, {
      id: tombstone.id,
      kind: 'tombstone',
      payload: tombstone,
      updatedAt: tombstone.deletedAt,
      path: pathForKind('tombstone', tombstone.id),
      locallyDeleted: true,
    });
  }
  return entries;
};

const planLocalOnly = (
  plan: SyncPlan,
  id: string,
  local: LocalEntry,
  metadata: SyncResourceState | undefined,
): void => {
  const modifiedSinceSync = isLocallyModified(local, metadata);
  if (metadata?.remoteEtag !== undefined && !modifiedSinceSync && metadata.dirty !== true) {
    plan.toDeleteLocal.push({ id, kind: local.kind });
    return;
  }
  if (metadata?.remoteEtag !== undefined && modifiedSinceSync) {
    plan.conflicts.push({
      id,
      kind: local.kind,
      localPayload: local.payload,
      remoteEtag: metadata.remoteEtag,
      remotePath: metadata.remotePath,
      reason: 'remote-deleted-local-modified',
    });
    return;
  }
  if (metadata?.dirty === true || metadata === undefined || modifiedSinceSync) {
    plan.toPush.push({
      id,
      kind: local.kind,
      localPayload: local.payload,
      ifNoneMatch: '*',
    });
  }
};

const planRemoteOnly = (
  plan: SyncPlan,
  id: string,
  kind: RemoteResourceKind,
  metadata: SyncResourceState | undefined,
  remoteEtag: string,
  remotePath: string,
): void => {
  if (metadata?.dirty === true && metadata.remoteEtag !== remoteEtag) {
    plan.conflicts.push({
      id,
      kind,
      remoteEtag,
      remotePath,
      reason: 'remote-deleted-local-modified',
    });
    return;
  }
  plan.toPull.push({ id, kind, remoteEtag, remotePath });
};

const planBothPresent = (
  plan: SyncPlan,
  id: string,
  local: LocalEntry,
  metadata: SyncResourceState | undefined,
  remoteEtag: string,
  remotePath: string,
): void => {
  const remoteUnchanged = metadata?.remoteEtag === remoteEtag;
  const dirty = metadata?.dirty === true || isLocallyModified(local, metadata);
  if (dirty && (metadata === undefined || remoteUnchanged)) {
    plan.toPush.push({
      id,
      kind: local.kind,
      localPayload: local.payload,
      ...(metadata?.remoteEtag === undefined
        ? { ifNoneMatch: '*' }
        : { ifMatch: metadata.remoteEtag }),
    });
    return;
  }
  if (!dirty && !remoteUnchanged) {
    plan.toPull.push({ id, kind: local.kind, remoteEtag, remotePath });
    return;
  }
  if (dirty && !remoteUnchanged) {
    plan.conflicts.push({
      id,
      kind: local.kind,
      localPayload: local.payload,
      remoteEtag,
      remotePath,
      reason: metadata?.remoteEtag === undefined ? 'both-modified' : 'etag-mismatch',
    });
  }
};

const planLocalTombstone = (
  plan: SyncPlan,
  id: string,
  local: LocalEntry,
  metadata: SyncResourceState | undefined,
  remote: { readonly kind: RemoteResourceKind; readonly etag: string } | undefined,
): void => {
  if (remote === undefined) {
    plan.toPush.push({ id, kind: 'tombstone', localPayload: local.payload, ifNoneMatch: '*' });
    return;
  }
  if (metadata?.remoteEtag === undefined || remote.etag === metadata.remoteEtag) {
    plan.toDeleteRemote.push({
      id,
      kind: remote.kind,
      remotePath: metadata?.remotePath ?? pathForKind(remote.kind, id),
      ...(metadata?.remoteEtag === undefined ? {} : { ifMatch: metadata.remoteEtag }),
    });
    plan.toPush.push({ id, kind: 'tombstone', localPayload: local.payload, ifNoneMatch: '*' });
    return;
  }
  plan.conflicts.push({
    id,
    kind: remote.kind,
    localPayload: local.payload,
    remoteEtag: remote.etag,
    remotePath: metadata.remotePath,
    reason: 'local-deleted-remote-modified',
  });
};

const isLocallyModified = (local: LocalEntry, metadata: SyncResourceState | undefined): boolean =>
  metadata === undefined || local.updatedAt > metadata.localUpdatedAt;
