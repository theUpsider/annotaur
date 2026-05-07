import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AnnotationsRepository, closeDb, openDb, TagsRepository } from '@/storage/index.js';

import { makeAnnotation, resetDatabase, tagOne, tagTwo } from './helpers.js';

describe('TagsRepository', () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it('creates a tag by name', async () => {
    /** @requirement FR-063 */
    const db = await openDb();
    const repo = new TagsRepository(db);

    const tag = await repo.upsert({ name: 'research', color: 'blue' });

    expect(tag.id).toMatch(/^tag_/u);
    expect(tag.name).toBe('research');
    closeDb(db);
  });

  it('upserts by name instead of duplicating', async () => {
    /** @requirement FR-063 */
    const db = await openDb();
    const repo = new TagsRepository(db);
    const first = await repo.upsert({ name: 'research', color: 'blue' });

    const second = await repo.upsert({ name: 'research', color: 'green' });

    expect(second.id).toBe(first.id);
    expect(second.color).toBe('green');
    closeDb(db);
  });

  it('preserves a provided id when creating', async () => {
    /** @requirement FR-063 */
    const db = await openDb();
    const repo = new TagsRepository(db);

    const tag = await repo.upsert({ id: tagOne, name: 'provided' });

    expect(tag.id).toBe(tagOne);
    closeDb(db);
  });

  it('lists tags', async () => {
    /** @requirement FR-063 */
    const db = await openDb();
    const repo = new TagsRepository(db);
    await repo.upsert({ name: 'one' });
    await repo.upsert({ name: 'two' });

    await expect(repo.list()).resolves.toHaveLength(2);
    closeDb(db);
  });

  it('gets a tag by id', async () => {
    /** @requirement FR-063 */
    const db = await openDb();
    const repo = new TagsRepository(db);
    const tag = await repo.upsert({ name: 'get-me' });

    await expect(repo.get(tag.id)).resolves.toEqual(tag);
    closeDb(db);
  });

  it('deletes a tag and strips it from annotation tag arrays atomically', async () => {
    /** @requirement FR-063 */
    const db = await openDb();
    const tags = new TagsRepository(db);
    const annotations = new AnnotationsRepository(db);
    await tags.upsert({ id: tagOne, name: 'one' });
    await tags.upsert({ id: tagTwo, name: 'two' });
    const annotation = makeAnnotation(1, { tags: [tagOne, tagTwo] });
    await annotations.put(annotation);

    await tags.delete(tagOne);

    await expect(tags.get(tagOne)).resolves.toBeNull();
    await expect(annotations.get(annotation.id)).resolves.toMatchObject({ tags: [tagTwo] });
    closeDb(db);
  });
});
