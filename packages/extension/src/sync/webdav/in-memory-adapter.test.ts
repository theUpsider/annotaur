import { describe, expect, it } from 'vitest';
import { InMemoryWebDavAdapter } from './in-memory-adapter.js';

const creds = { url: 'https://dav.example/root/', username: 'u', password: 'p' };
const bodyText = async (body: ArrayBuffer): Promise<string> => new TextDecoder().decode(body);

describe('InMemoryWebDavAdapter', () => {
  it('tests connection successfully', async () => {
    await expect(new InMemoryWebDavAdapter().testConnection(creds)).resolves.toMatchObject({
      ok: true,
    });
  });

  it('supports override test result', async () => {
    await expect(
      new InMemoryWebDavAdapter(() => ({ ok: false, latencyMs: 3 })).testConnection(creds),
    ).resolves.toMatchObject({ ok: false, latencyMs: 3 });
  });

  it('creates collections with MKCOL', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.mkcol(creds, 'a');
    await expect(adapter.list(creds, 'a')).resolves.toMatchObject({
      collection: { isCollection: true, displayName: 'a' },
    });
  });

  it('fails MKCOL when parent is missing', async () => {
    await expect(new InMemoryWebDavAdapter().mkcol(creds, 'a/b')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('fails MKCOL when collection exists', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.mkcol(creds, 'a');
    await expect(adapter.mkcol(creds, 'a')).rejects.toMatchObject({ code: 'conflict' });
  });

  it('puts and gets a resource', async () => {
    /** @requirement FR-042 */
    const adapter = new InMemoryWebDavAdapter();
    const written = await adapter.put(creds, 'a.txt', 'hello', { contentType: 'text/plain' });
    const read = await adapter.get(creds, 'a.txt');
    expect(written.etag).toBe(read.etag);
    expect(read.contentType).toBe('text/plain');
    await expect(bodyText(read.body)).resolves.toBe('hello');
  });

  it('returns notFound for missing GET', async () => {
    await expect(new InMemoryWebDavAdapter().get(creds, 'missing')).rejects.toMatchObject({
      code: 'notFound',
    });
  });

  it('deletes existing resource', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.put(creds, 'a.txt', 'hello');
    await adapter.delete(creds, 'a.txt');
    await expect(adapter.get(creds, 'a.txt')).rejects.toMatchObject({ code: 'notFound' });
  });

  it('returns notFound for missing DELETE', async () => {
    await expect(new InMemoryWebDavAdapter().delete(creds, 'missing')).rejects.toMatchObject({
      code: 'notFound',
    });
  });

  it('enforces If-Match mismatch on PUT', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.put(creds, 'a.txt', 'hello');
    await expect(adapter.put(creds, 'a.txt', 'new', { ifMatch: '"wrong"' })).rejects.toMatchObject({
      code: 'precondition',
    });
  });

  it('enforces If-Match mismatch on DELETE', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.put(creds, 'a.txt', 'hello');
    await expect(adapter.delete(creds, 'a.txt', { ifMatch: '"wrong"' })).rejects.toMatchObject({
      code: 'precondition',
    });
  });

  it('enforces If-None-Match create semantics', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.put(creds, 'a.txt', 'hello');
    await expect(adapter.put(creds, 'a.txt', 'again', { ifNoneMatch: '*' })).rejects.toMatchObject({
      code: 'precondition',
    });
  });

  it('lists direct children only for Depth 1 semantics', async () => {
    const adapter = new InMemoryWebDavAdapter();
    await adapter.mkcol(creds, 'a');
    await adapter.mkcol(creds, 'a/b');
    await adapter.put(creds, 'a/top.txt', 'top');
    await adapter.put(creds, 'a/b/nested.txt', 'nested');
    const listed = await adapter.list(creds, 'a');
    expect(listed.children.map((child) => child.displayName).sort()).toEqual(['b', 'top.txt']);
  });
});
