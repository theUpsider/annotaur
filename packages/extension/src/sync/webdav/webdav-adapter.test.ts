import { describe, expect, it, vi } from 'vitest';
import {
  connectionRequestHeaders,
  isMkcolConflictStatus,
  isSuccessfulWebDavListStatus,
  isSuccessfulWebDavWriteStatus,
  listRequestHeaders,
  parseDavComplianceHeader,
  parseLastModifiedHeader,
  RealWebDavAdapter,
  webDavAdapterName,
  webDavContentHeaders,
  webDavDeleteHeaders,
} from './webdav-adapter.js';
import type { WebDavFetch } from './types.js';

const creds = { url: 'https://dav.example/root/', username: 'u', password: 'p' };
const insecureCreds = { ...creds, url: 'http://dav.example/root/' };
const responseInit = (statusCode: number, headers?: HeadersInit): ResponseInit =>
  headers === undefined ? { status: statusCode } : { status: statusCode, headers };
const response = (status: number, body = '', headers?: HeadersInit): Response =>
  new Response(status === 204 ? null : body, responseInit(status, headers));
type WebDavFetchInit = Parameters<WebDavFetch>[1];
const listXml =
  '<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/root/</D:href><D:propstat><D:prop><D:displayname>root</D:displayname><D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response><D:response><D:href>/root/a.txt</D:href><D:propstat><D:prop><D:displayname>a.txt</D:displayname><D:getetag>"e"</D:getetag></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>';

describe('RealWebDavAdapter', () => {
  it('testConnection sends PROPFIND Depth 0 and returns DAV data', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () =>
      response(207, '', { Server: 'nginx', DAV: '1, 2' }),
    );
    const result = await new RealWebDavAdapter({ fetchImpl }).testConnection(creds);
    expect(result).toMatchObject({ ok: true, serverHeader: 'nginx', davCompliance: ['1', '2'] });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://dav.example/root/',
      expect.objectContaining({ method: 'PROPFIND' }),
    );
  });

  it('testConnection returns ok false with error instead of throwing', async () => {
    const result = await new RealWebDavAdapter().testConnection(insecureCreds);
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('invalidUrl');
  });

  it('lists and parses children', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(207, listXml));
    const result = await new RealWebDavAdapter({ fetchImpl }).list(creds, '');
    expect(result.children[0]).toMatchObject({ displayName: 'a.txt', etag: '"e"' });
  });

  it('GET returns body and decoded headers', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () =>
      response(200, 'hello', {
        ETag: '"e"',
        'Last-Modified': 'Wed, 21 Oct 2015 07:28:00 GMT',
        'Content-Type': 'text/plain',
      }),
    );
    const result = await new RealWebDavAdapter({ fetchImpl }).get(creds, 'a.txt');
    expect(new TextDecoder().decode(result.body)).toBe('hello');
    expect(result.etag).toBe('"e"');
    expect(result.lastModified).toBe(Date.parse('Wed, 21 Oct 2015 07:28:00 GMT'));
  });

  it('PUT returns response ETag', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(201, '', { ETag: '"new"' }));
    await expect(
      new RealWebDavAdapter({ fetchImpl }).put(creds, 'a.txt', 'hello'),
    ).resolves.toMatchObject({ href: 'https://dav.example/root/a.txt', etag: '"new"' });
  });

  it('forwards If-Match precondition', async () => {
    let headers = new Headers();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      headers = init.headers;
      return response(204);
    });
    await new RealWebDavAdapter({ fetchImpl }).put(creds, 'a.txt', 'hello', { ifMatch: '"e"' });
    expect(headers.get('If-Match')).toBe('"e"');
  });

  it('forwards If-None-Match create guard', async () => {
    let headers = new Headers();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      headers = init.headers;
      return response(201);
    });
    await new RealWebDavAdapter({ fetchImpl }).put(creds, 'a.txt', 'hello', { ifNoneMatch: '*' });
    expect(headers.get('If-None-Match')).toBe('*');
  });

  it('rejects HTTP when insecure mode is disabled', async () => {
    await expect(new RealWebDavAdapter().get(insecureCreds, 'a')).rejects.toMatchObject({
      code: 'invalidUrl',
    });
  });

  it('accepts HTTP when insecure mode is enabled', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(200, 'ok'));
    await expect(
      new RealWebDavAdapter({ allowInsecure: true, fetchImpl }).get(insecureCreds, 'a'),
    ).resolves.toBeDefined();
  });

  it('DELETE succeeds on 204', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(204));
    await expect(
      new RealWebDavAdapter({ fetchImpl }).delete(creds, 'a.txt'),
    ).resolves.toBeUndefined();
  });

  it('DELETE forwards If-Match', async () => {
    let headers = new Headers();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      headers = init.headers;
      return response(204);
    });
    await new RealWebDavAdapter({ fetchImpl }).delete(creds, 'a.txt', { ifMatch: '"e"' });
    expect(headers.get('If-Match')).toBe('"e"');
  });

  it('DELETE maps 412 to precondition', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(412));
    await expect(new RealWebDavAdapter({ fetchImpl }).delete(creds, 'a.txt')).rejects.toMatchObject(
      { code: 'precondition' },
    );
  });

  it('MKCOL succeeds on 201', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(201));
    await expect(new RealWebDavAdapter({ fetchImpl }).mkcol(creds, 'a')).resolves.toBeUndefined();
  });

  it('MKCOL maps 405 to conflict', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(405));
    await expect(new RealWebDavAdapter({ fetchImpl }).mkcol(creds, 'a')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('MKCOL maps 409 to conflict', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => response(409));
    await expect(new RealWebDavAdapter({ fetchImpl }).mkcol(creds, 'a')).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('propagates abort as network', async () => {
    const controller = new AbortController();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      controller.abort();
      init.signal?.throwIfAborted();
      return response(200);
    });
    await expect(
      new RealWebDavAdapter({ fetchImpl }).get(creds, 'a', { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('passes timeout override to request path', async () => {
    vi.useFakeTimers();
    const fetchImpl: WebDavFetch = vi.fn(
      (_url: string, init: WebDavFetchInit): Promise<Response> =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))),
        ),
    );
    const promise = expect(
      new RealWebDavAdapter({ fetchImpl }).get(creds, 'a', { timeoutMs: 5 }),
    ).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(6);
    await promise;
    vi.useRealTimers();
  });

  it('sends content type on PUT', async () => {
    let headers = new Headers();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      headers = init.headers;
      return response(200);
    });
    await new RealWebDavAdapter({ fetchImpl }).put(creds, 'a.json', '{}', {
      contentType: 'application/json',
    });
    expect(headers.get('Content-Type')).toBe('application/json');
  });
  it('exposes protocol helper functions', () => {
    expect(
      webDavContentHeaders({ ifMatch: '"e"', ifNoneMatch: '*', contentType: 'text/plain' }).get(
        'If-Match',
      ),
    ).toBe('"e"');
    expect(webDavDeleteHeaders({ ifMatch: '"e"' }).get('If-Match')).toBe('"e"');
    expect(parseDavComplianceHeader('1, 2')).toEqual(['1', '2']);
    expect(parseLastModifiedHeader('Wed, 21 Oct 2015 07:28:00 GMT')).toBe(
      Date.parse('Wed, 21 Oct 2015 07:28:00 GMT'),
    );
    expect(isSuccessfulWebDavWriteStatus(204)).toBe(true);
    expect(isSuccessfulWebDavListStatus(207)).toBe(true);
    expect(isMkcolConflictStatus(405)).toBe(true);
    expect(connectionRequestHeaders().get('Depth')).toBe('0');
    expect(listRequestHeaders().get('Depth')).toBe('1');
    expect(webDavAdapterName()).toBe('RealWebDavAdapter');
  });
});
