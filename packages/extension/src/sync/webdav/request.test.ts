import { describe, expect, it, vi } from 'vitest';
import {
  buildWebDavHeaders,
  computeRetryDelayMs,
  defaultRetryAttempts,
  defaultTimeoutMs,
  hasRequestBody,
  isRetryableMethod,
  methodAllowsRedirectRewrite,
  normalizeMethod,
  request,
  requestSupportsBody,
  retryPlan,
} from './request.js';
import type { WebDavFetch } from './types.js';

const creds = { url: 'https://dav.example/', username: 'user', password: 'pass' };
type WebDavFetchInit = Parameters<WebDavFetch>[1];
const responseInit = (statusCode: number, headers?: HeadersInit): ResponseInit =>
  headers === undefined ? { status: statusCode } : { status: statusCode, headers };
const ok = (body = 'ok', headers?: HeadersInit): Response =>
  new Response(body, responseInit(200, headers));
const status = (code: number, text = 'x'): Response =>
  new Response('', { status: code, statusText: text });
const text = async (buffer: ArrayBuffer): Promise<string> => new TextDecoder().decode(buffer);

describe('WebDAV raw request', () => {
  it('returns status headers and body on success', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => ok('body', { ETag: '"e"' }));
    const result = await request('GET', 'https://dav.example/a', { creds, fetchImpl });
    expect(result.status).toBe(200);
    expect(result.headers.get('ETag')).toBe('"e"');
    await expect(text(result.body)).resolves.toBe('body');
  });

  it('throws auth on 401', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => status(401, 'Unauthorized'));
    await expect(
      request('GET', 'https://dav.example/a', { creds, fetchImpl }),
    ).rejects.toMatchObject({ code: 'auth' });
  });

  it('retries 5xx up to max attempts then surfaces serverError', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => status(503, 'Down'));
    const sleeps: number[] = [];
    await expect(
      request('GET', 'https://dav.example/a', {
        creds,
        fetchImpl,
        retry: {
          maxAttempts: 3,
          baseMs: 10,
          rng: () => 0.5,
          sleep: (ms) => {
            sleeps.push(ms);
            return Promise.resolve();
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'serverError' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([10, 20]);
  });

  it('retries 429', async () => {
    const fetchImpl: WebDavFetch = vi
      .fn()
      .mockResolvedValueOnce(status(429))
      .mockResolvedValueOnce(ok());
    await expect(
      request('GET', 'https://dav.example/a', {
        creds,
        fetchImpl,
        retry: { sleep: () => Promise.resolve(), rng: () => 0.5 },
      }),
    ).resolves.toMatchObject({ status: 200 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('retries 408', async () => {
    const fetchImpl: WebDavFetch = vi
      .fn()
      .mockResolvedValueOnce(status(408))
      .mockResolvedValueOnce(ok());
    await request('GET', 'https://dav.example/a', {
      creds,
      fetchImpl,
      retry: { sleep: () => Promise.resolve(), rng: () => 0.5 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('throws precondition without retry', async () => {
    const fetchImpl: WebDavFetch = vi.fn(async () => status(412));
    await expect(
      request('PUT', 'https://dav.example/a', { creds, fetchImpl }),
    ).rejects.toMatchObject({ code: 'precondition' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('surfaces caller abort as network with cause', async () => {
    const controller = new AbortController();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      controller.abort();
      init.signal?.throwIfAborted();
      return ok();
    });
    await expect(
      request('GET', 'https://dav.example/a', { creds, fetchImpl, signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'network' });
  });

  it('surfaces timeout as timeout', async () => {
    vi.useFakeTimers();
    const fetchImpl: WebDavFetch = vi.fn(
      (_url: string, init: WebDavFetchInit): Promise<Response> =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError'))),
        ),
    );
    const promise = expect(
      request('GET', 'https://dav.example/a', {
        creds,
        fetchImpl,
        timeoutMs: 5,
        retry: { maxAttempts: 1 },
      }),
    ).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(6);
    await promise;
    vi.useRealTimers();
  });

  it('passes body verbatim', async () => {
    let seen: BodyInit | undefined;
    const body = new TextEncoder().encode('hello').buffer;
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      seen = init.body;
      return ok();
    });
    await request('PUT', 'https://dav.example/a', { creds, fetchImpl, body });
    expect(seen).toBe(body);
  });

  it('merges headers with defaults', async () => {
    let headers = new Headers();
    const fetchImpl: WebDavFetch = vi.fn(async (_url: string, init: WebDavFetchInit) => {
      headers = init.headers;
      return ok();
    });
    await request('PROPFIND', 'https://dav.example/a', {
      creds,
      fetchImpl,
      headers: { Depth: '1' },
    });
    expect(headers.get('Depth')).toBe('1');
    expect(headers.get('Authorization')).toBe('Basic dXNlcjpwYXNz');
    expect(headers.get('Accept')).toBe('*/*');
  });
  it('exposes retry and method helpers', () => {
    expect(computeRetryDelayMs(1, { baseMs: 10, rng: () => 0.5 })).toBe(20);
    expect(retryPlan(3, 10, () => 0.5)).toEqual([10, 20]);
    expect(buildWebDavHeaders(creds).get('Authorization')).toBe('Basic dXNlcjpwYXNz');
    expect(requestSupportsBody('PUT')).toBe(true);
    expect(hasRequestBody('x')).toBe(true);
    expect(defaultTimeoutMs()).toBe(15000);
    expect(defaultRetryAttempts()).toBe(3);
    expect(methodAllowsRedirectRewrite('GET')).toBe(true);
    expect(normalizeMethod(' put ')).toBe('PUT');
    expect(isRetryableMethod('PROPFIND')).toBe(true);
  });
});
