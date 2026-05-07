import { canonicalizeUrl } from '@shared/index.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { closeDb, DocumentsRepository, openDb } from '@/storage/index.js';

import { resetDatabase } from './helpers.js';

describe('DocumentsRepository', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('upsertByUrl creates a document', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new DocumentsRepository(db);

    const document = await repo.upsertByUrl('HTTPS://Example.com/path/?b=2&a=1#ignored', 'Example');

    expect(document.id).toMatch(/^doc_/u);
    expect(document.canonicalUrl).toBe('https://example.com/path?a=1&b=2');
    closeDb(db);
  });

  it('upsertByUrl returns the existing canonical document on second call', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new DocumentsRepository(db);
    const first = await repo.upsertByUrl('https://example.com/path?b=2&a=1#one', 'First');

    const second = await repo.upsertByUrl('https://EXAMPLE.com/path/?a=1&b=2#two', 'Second');

    expect(second.id).toBe(first.id);
    expect(second.createdAt).toBe(first.createdAt);
    closeDb(db);
  });

  it('upsertByUrl updates title and updatedAt for existing documents', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new DocumentsRepository(db);
    const first = await repo.upsertByUrl('https://example.com/path', 'First');

    const second = await repo.upsertByUrl('https://example.com/path', 'Second');

    expect(second.title).toBe('Second');
    expect(second.updatedAt >= first.updatedAt).toBe(true);
    closeDb(db);
  });

  it('gets documents by id', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new DocumentsRepository(db);
    const document = await repo.upsertByUrl('https://example.com/get', 'Get');

    await expect(repo.get(document.id)).resolves.toEqual(document);
    closeDb(db);
  });

  it('finds documents by canonical url', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new DocumentsRepository(db);
    await repo.upsertByUrl('https://example.com/find#hash', 'Find');

    const found = await repo.findByCanonicalUrl(canonicalizeUrl('https://example.com/find'));

    expect(found?.title).toBe('Find');
    closeDb(db);
  });

  it('lists all documents', async () => {
    /** @requirement FR-020 */
    const db = await openDb();
    const repo = new DocumentsRepository(db);
    await repo.upsertByUrl('https://example.com/one', 'One');
    await repo.upsertByUrl('https://example.com/two', 'Two');

    await expect(repo.listAll()).resolves.toHaveLength(2);
    closeDb(db);
  });
});
