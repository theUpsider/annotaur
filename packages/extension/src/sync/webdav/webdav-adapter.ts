import { mapHttpStatusToError } from './errors.js';
import {
  connectionPropfindBody,
  multistatusPropfindBody,
  parseMultistatus,
} from './multistatus.js';
import { request } from './request.js';
import {
  WebDavError,
  type WebDavAdapter,
  type WebDavCredentials,
  type WebDavDeleteOpts,
  type WebDavFetch,
  type WebDavGetResult,
  type WebDavListResult,
  type WebDavPutOpts,
  type WebDavRequestOpts,
  type WebDavTestResult,
  type WebDavWriteResult,
} from './types.js';
import { joinPath, validateBaseUrl } from './url.js';

export type RealWebDavAdapterOptions = {
  readonly allowInsecure?: boolean | undefined;
  readonly fetchImpl?: WebDavFetch | undefined;
};

const decodeUtf8 = (body: ArrayBuffer): string => new TextDecoder().decode(body);

const parseHttpDateHeader = (value: string | null): number | undefined => {
  if (value === null) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const headerOrUndefined = (headers: Headers, name: string): string | undefined =>
  headers.get(name) ?? undefined;

const davCompliance = (value: string | undefined): readonly string[] | undefined =>
  value === undefined
    ? undefined
    : value
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0);

const elapsed = (started: number): number => Math.max(0, Math.round(performance.now() - started));

export class RealWebDavAdapter implements WebDavAdapter {
  readonly #allowInsecure: boolean;
  readonly #fetchImpl: WebDavFetch | undefined;

  constructor(options: RealWebDavAdapterOptions = {}) {
    this.#allowInsecure = options.allowInsecure === true;
    this.#fetchImpl = options.fetchImpl;
  }

  async testConnection(
    creds: WebDavCredentials,
    opts: WebDavRequestOpts = {},
  ): Promise<WebDavTestResult> {
    const started = performance.now();
    try {
      const baseUrl = this.#baseUrl(creds);
      const response = await request('PROPFIND', baseUrl, {
        creds,
        body: connectionPropfindBody(),
        headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
        signal: opts.signal,
        timeoutMs: opts.timeoutMs,
        fetchImpl: this.#fetchImpl,
      });
      return {
        ok: true,
        latencyMs: elapsed(started),
        ...optional('serverHeader', headerOrUndefined(response.headers, 'Server')),
        ...optional('davCompliance', davCompliance(headerOrUndefined(response.headers, 'DAV'))),
      };
    } catch (err) {
      return { ok: false, latencyMs: elapsed(started), error: this.#toError(err) };
    }
  }

  async list(
    creds: WebDavCredentials,
    path: string,
    opts: WebDavRequestOpts = {},
  ): Promise<WebDavListResult> {
    const href = this.#href(creds, path);
    const response = await request('PROPFIND', href, {
      creds,
      body: multistatusPropfindBody(),
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      signal: opts.signal,
      timeoutMs: opts.timeoutMs,
      fetchImpl: this.#fetchImpl,
    });
    return parseMultistatus(decodeUtf8(response.body), href);
  }

  async get(
    creds: WebDavCredentials,
    path: string,
    opts: WebDavRequestOpts = {},
  ): Promise<WebDavGetResult> {
    const response = await request('GET', this.#href(creds, path), {
      creds,
      signal: opts.signal,
      timeoutMs: opts.timeoutMs,
      fetchImpl: this.#fetchImpl,
    });
    return {
      body: response.body,
      ...optional('etag', headerOrUndefined(response.headers, 'ETag')),
      ...optional('lastModified', parseHttpDateHeader(response.headers.get('Last-Modified'))),
      ...optional('contentType', headerOrUndefined(response.headers, 'Content-Type')),
    };
  }

  async put(
    creds: WebDavCredentials,
    path: string,
    body: ArrayBuffer | string,
    opts: WebDavPutOpts = {},
  ): Promise<WebDavWriteResult> {
    const href = this.#href(creds, path);
    const headers = new Headers();
    if (opts.ifMatch !== undefined) headers.set('If-Match', opts.ifMatch);
    if (opts.ifNoneMatch !== undefined) headers.set('If-None-Match', opts.ifNoneMatch);
    if (opts.contentType !== undefined) headers.set('Content-Type', opts.contentType);
    const response = await request('PUT', href, {
      creds,
      body,
      headers,
      signal: opts.signal,
      timeoutMs: opts.timeoutMs,
      fetchImpl: this.#fetchImpl,
    });
    return { href, ...optional('etag', headerOrUndefined(response.headers, 'ETag')) };
  }

  async delete(creds: WebDavCredentials, path: string, opts: WebDavDeleteOpts = {}): Promise<void> {
    const headers = new Headers();
    if (opts.ifMatch !== undefined) headers.set('If-Match', opts.ifMatch);
    await request('DELETE', this.#href(creds, path), {
      creds,
      headers,
      signal: opts.signal,
      timeoutMs: opts.timeoutMs,
      fetchImpl: this.#fetchImpl,
    });
  }

  async mkcol(creds: WebDavCredentials, path: string, opts: WebDavRequestOpts = {}): Promise<void> {
    const href = this.#href(creds, path);
    try {
      await request('MKCOL', href, {
        creds,
        signal: opts.signal,
        timeoutMs: opts.timeoutMs,
        fetchImpl: this.#fetchImpl,
      });
    } catch (err) {
      if (err instanceof WebDavError && (err.status === 405 || err.status === 409)) {
        throw new WebDavError('conflict', 'WebDAV collection conflict', {
          status: err.status,
          cause: err,
        });
      }
      throw err;
    }
  }

  #baseUrl(creds: WebDavCredentials): string {
    const validation = validateBaseUrl(creds.url, { allowInsecure: this.#allowInsecure });
    if (!validation.ok) throw validation.error;
    return validation.normalized;
  }

  #href(creds: WebDavCredentials, path: string): string {
    return joinPath(this.#baseUrl(creds), path);
  }

  #toError(err: unknown): WebDavError {
    if (err instanceof WebDavError) return err;
    return (
      mapHttpStatusToError(500, 'Unexpected WebDAV failure') ??
      new WebDavError('serverError', 'WebDAV failed')
    );
  }
}

export const webDavContentHeaders = (opts: WebDavPutOpts): Headers => {
  const headers = new Headers();
  if (opts.ifMatch !== undefined) headers.set('If-Match', opts.ifMatch);
  if (opts.ifNoneMatch !== undefined) headers.set('If-None-Match', opts.ifNoneMatch);
  if (opts.contentType !== undefined) headers.set('Content-Type', opts.contentType);
  return headers;
};

const optional = <Key extends string, Value>(
  key: Key,
  value: Value | undefined,
): { readonly [K in Key]?: Value } =>
  (value === undefined ? {} : { [key]: value }) as { readonly [K in Key]?: Value };

export const webDavDeleteHeaders = (opts: WebDavDeleteOpts): Headers => {
  const headers = new Headers();
  if (opts.ifMatch !== undefined) headers.set('If-Match', opts.ifMatch);
  return headers;
};

export const parseDavComplianceHeader = (
  value: string | undefined,
): readonly string[] | undefined => davCompliance(value);

export const parseLastModifiedHeader = (value: string | null): number | undefined =>
  parseHttpDateHeader(value);

export const isSuccessfulWebDavWriteStatus = (status: number): boolean =>
  status === 200 || status === 201 || status === 204;

export const isSuccessfulWebDavListStatus = (status: number): boolean => status === 207;

export const isMkcolConflictStatus = (status: number): boolean => status === 405 || status === 409;

export const connectionRequestHeaders = (): Headers => {
  const headers = new Headers();
  headers.set('Depth', '0');
  headers.set('Content-Type', 'application/xml; charset=utf-8');
  return headers;
};

export const listRequestHeaders = (): Headers => {
  const headers = new Headers();
  headers.set('Depth', '1');
  headers.set('Content-Type', 'application/xml; charset=utf-8');
  return headers;
};

export const webDavAdapterName = (): string => 'RealWebDavAdapter';
