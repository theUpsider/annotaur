import { describe, expect, it, vi } from 'vitest';
import { RealWebDavAdapter } from './webdav-adapter.js';
import type { WebDavFetch } from './types.js';

const creds = { url: 'https://dav.example/root/', username: 'u', password: 'p' };
const responseInit = (statusCode: number, headers?: HeadersInit): ResponseInit =>
  headers === undefined ? { status: statusCode } : { status: statusCode, headers };
const ok = (status: number, body = '', headers?: HeadersInit): Response =>
  new Response(status === 204 ? null : body, responseInit(status, headers));
type WebDavFetchInit = Parameters<WebDavFetch>[1];
const emptyList =
  '<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/root/</D:href><D:propstat><D:prop><D:displayname>root</D:displayname><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>';
const fullList =
  '<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/root/</D:href><D:propstat><D:prop><D:displayname>root</D:displayname><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response><D:response><D:href>/root/a.json</D:href><D:propstat><D:prop><D:displayname>a.json</D:displayname><D:getcontenttype>application/json</D:getcontenttype><D:getcontentlength>2</D:getcontentlength><D:getetag>"e1"</D:getetag></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>';

describe('WebDAV integration flow with fake fetch', () => {
  it('walks a happy path and records exact protocol details', async () => {
    /** @requirement FR-041 FR-042 FR-043 FR-045 FR-047 */
    const fetchImpl: WebDavFetch = vi
      .fn()
      .mockResolvedValueOnce(ok(207, '', { Server: 'davd', DAV: '1, 2' }))
      .mockResolvedValueOnce(ok(201))
      .mockResolvedValueOnce(ok(201, '', { ETag: '"e1"' }))
      .mockResolvedValueOnce(ok(207, fullList))
      .mockResolvedValueOnce(ok(200, '{}', { ETag: '"e1"', 'Content-Type': 'application/json' }))
      .mockResolvedValueOnce(ok(204))
      .mockResolvedValueOnce(ok(207, emptyList));
    const adapter = new RealWebDavAdapter({ fetchImpl });

    const test = await adapter.testConnection(creds);
    await adapter.mkcol(creds, 'sync');
    const put = await adapter.put(creds, 'a.json', '{}', {
      ifNoneMatch: '*',
      contentType: 'application/json',
    });
    const listed = await adapter.list(creds, '');
    const got = await adapter.get(creds, 'a.json');
    await adapter.delete(creds, 'a.json', { ifMatch: '"e1"' });
    const emptied = await adapter.list(creds, '');

    expect(test).toMatchObject({ ok: true, serverHeader: 'davd', davCompliance: ['1', '2'] });
    expect(put.etag).toBe('"e1"');
    expect(listed.children).toHaveLength(1);
    expect(got.contentType).toBe('application/json');
    expect(new TextDecoder().decode(got.body)).toBe('{}');
    expect(emptied.children).toHaveLength(0);
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      'https://dav.example/root/',
      expect.objectContaining({ method: 'PROPFIND' }),
    );
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      'https://dav.example/root/sync',
      expect.objectContaining({ method: 'MKCOL' }),
    );
    const putInit = vi.mocked(fetchImpl).mock.calls[2]![1];
    expect(putInit.headers.get('If-None-Match')).toBe('*');
    expect(putInit.headers.get('Content-Type')).toBe('application/json');
    expect(putInit.body).toBe('{}');
    const deleteInit = vi.mocked(fetchImpl).mock.calls[5]![1];
    expect(deleteInit.headers.get('If-Match')).toBe('"e1"');
  });

  it('covers sad paths for auth precondition retry abort and timeout', async () => {
    const authFetch: WebDavFetch = vi.fn(async () => ok(401));
    await expect(
      new RealWebDavAdapter({ fetchImpl: authFetch }).put(creds, 'a', 'x'),
    ).rejects.toMatchObject({ code: 'auth' });
    const preconditionFetch: WebDavFetch = vi.fn(async () => ok(412));
    await expect(
      new RealWebDavAdapter({ fetchImpl: preconditionFetch }).put(creds, 'a', 'x'),
    ).rejects.toMatchObject({ code: 'precondition' });
    const retryFetch: WebDavFetch = vi.fn(async () => ok(503));
    await expect(
      new RealWebDavAdapter({ fetchImpl: retryFetch }).get(creds, 'a'),
    ).rejects.toMatchObject({ code: 'serverError' });
    expect(retryFetch).toHaveBeenCalledTimes(3);
    const controller = new AbortController();
    const abortFetch: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      controller.abort();
      init.signal?.throwIfAborted();
      return ok(200);
    });
    await expect(
      new RealWebDavAdapter({ fetchImpl: abortFetch }).get(creds, 'a', {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'network' });
    vi.useFakeTimers();
    const timeoutFetch: WebDavFetch = vi.fn(
      (_url: string, init: WebDavFetchInit): Promise<Response> =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))),
        ),
    );
    const promise = expect(
      new RealWebDavAdapter({ fetchImpl: timeoutFetch }).get(creds, 'a', { timeoutMs: 5 }),
    ).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(6);
    await promise;
    vi.useRealTimers();
  });
});
