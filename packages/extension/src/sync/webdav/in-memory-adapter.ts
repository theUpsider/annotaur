import {
  WebDavError,
  type WebDavAdapter,
  type WebDavCredentials,
  type WebDavDeleteOpts,
  type WebDavGetResult,
  type WebDavListResult,
  type WebDavPutOpts,
  type WebDavResource,
  type WebDavRequestOpts,
  type WebDavTestResult,
  type WebDavWriteResult,
} from './types.js';
import { joinPath, lastPathSegment, parentPathKey, pathKey } from './url.js';

type StoredResource = {
  readonly body: ArrayBuffer;
  readonly etag: string;
  readonly lastModified: number;
  readonly contentType?: string;
};

export type WebDavTestResultOverride = (
  creds: WebDavCredentials,
) => Promise<WebDavTestResult> | WebDavTestResult;

const cloneBuffer = (body: ArrayBuffer): ArrayBuffer => body.slice(0);

const stringToBuffer = (body: string): ArrayBuffer => new TextEncoder().encode(body).buffer;

const bodyToBuffer = (body: ArrayBuffer | string): ArrayBuffer =>
  typeof body === 'string' ? stringToBuffer(body) : cloneBuffer(body);

const normalizeCollectionKey = (path: string): string => {
  const key = pathKey(path);
  return key === '/' ? '/' : key.replace(/\/$/, '');
};

const directChildOf = (parent: string, child: string): boolean => {
  const normalizedParent = normalizeCollectionKey(parent);
  const normalizedChild = normalizeCollectionKey(child);
  if (normalizedChild === normalizedParent) return false;
  return parentPathKey(normalizedChild) === normalizedParent;
};

export class InMemoryWebDavAdapter implements WebDavAdapter {
  readonly #resources = new Map<string, StoredResource>();
  readonly #collections = new Set<string>(['/']);
  #etagCounter = 0;

  constructor(private readonly testOverride?: WebDavTestResultOverride) {}

  testConnection(creds: WebDavCredentials, _opts?: WebDavRequestOpts): Promise<WebDavTestResult> {
    if (this.testOverride !== undefined) return Promise.resolve(this.testOverride(creds));
    return Promise.resolve({ ok: true, latencyMs: 1, davCompliance: ['1', '2'] });
  }

  list(
    creds: WebDavCredentials,
    path: string,
    _opts?: WebDavRequestOpts,
  ): Promise<WebDavListResult> {
    const collectionKey = normalizeCollectionKey(path);
    if (!this.#collections.has(collectionKey)) {
      return Promise.reject(
        new WebDavError('notFound', 'WebDAV collection not found', { status: 404 }),
      );
    }
    const collection = this.#collectionResource(creds.url, collectionKey);
    const childCollections = Array.from(this.#collections)
      .filter((key) => directChildOf(collectionKey, key))
      .map((key) => this.#collectionResource(creds.url, key));
    const childResources = Array.from(this.#resources.entries())
      .filter(([key]) => directChildOf(collectionKey, key))
      .map(([key, resource]) => this.#fileResource(creds.url, key, resource));
    return Promise.resolve({ collection, children: [...childCollections, ...childResources] });
  }

  get(
    _creds: WebDavCredentials,
    path: string,
    _opts?: WebDavRequestOpts,
  ): Promise<WebDavGetResult> {
    const key = pathKey(path);
    const resource = this.#resources.get(key);
    if (resource === undefined) {
      return Promise.reject(
        new WebDavError('notFound', 'WebDAV resource not found', { status: 404 }),
      );
    }
    return Promise.resolve({
      body: cloneBuffer(resource.body),
      etag: resource.etag,
      lastModified: resource.lastModified,
      ...(resource.contentType === undefined ? {} : { contentType: resource.contentType }),
    });
  }

  put(
    creds: WebDavCredentials,
    path: string,
    body: ArrayBuffer | string,
    opts: WebDavPutOpts = {},
  ): Promise<WebDavWriteResult> {
    const key = pathKey(path);
    const existing = this.#resources.get(key);
    const parent = parentPathKey(key);
    if (!this.#collections.has(parent)) {
      return Promise.reject(
        new WebDavError('conflict', 'WebDAV parent collection is missing', { status: 409 }),
      );
    }
    if (opts.ifNoneMatch === '*' && existing !== undefined) {
      return Promise.reject(
        new WebDavError('precondition', 'WebDAV resource already exists', { status: 412 }),
      );
    }
    if (opts.ifMatch !== undefined && existing?.etag !== opts.ifMatch) {
      return Promise.reject(
        new WebDavError('precondition', 'WebDAV ETag precondition failed', { status: 412 }),
      );
    }
    const etag = this.#nextEtag();
    this.#resources.set(key, {
      body: bodyToBuffer(body),
      etag,
      lastModified: Date.now(),
      ...(opts.contentType === undefined ? {} : { contentType: opts.contentType }),
    });
    return Promise.resolve({ href: joinPath(creds.url, key), etag });
  }

  delete(_creds: WebDavCredentials, path: string, opts: WebDavDeleteOpts = {}): Promise<void> {
    const key = pathKey(path);
    const existing = this.#resources.get(key);
    if (existing === undefined) {
      return Promise.reject(
        new WebDavError('notFound', 'WebDAV resource not found', { status: 404 }),
      );
    }
    if (opts.ifMatch !== undefined && existing.etag !== opts.ifMatch) {
      return Promise.reject(
        new WebDavError('precondition', 'WebDAV ETag precondition failed', { status: 412 }),
      );
    }
    this.#resources.delete(key);
    return Promise.resolve();
  }

  mkcol(_creds: WebDavCredentials, path: string, _opts?: WebDavRequestOpts): Promise<void> {
    const key = normalizeCollectionKey(path);
    if (this.#collections.has(key) || this.#resources.has(key)) {
      return Promise.reject(
        new WebDavError('conflict', 'WebDAV collection already exists', { status: 409 }),
      );
    }
    const parent = parentPathKey(key);
    if (!this.#collections.has(parent)) {
      return Promise.reject(
        new WebDavError('conflict', 'WebDAV parent collection is missing', { status: 409 }),
      );
    }
    this.#collections.add(key);
    return Promise.resolve();
  }

  #collectionResource(baseUrl: string, key: string): WebDavResource {
    const href = joinPath(baseUrl, key === '/' ? '' : key);
    return { href, displayName: key === '/' ? '' : lastPathSegment(href), isCollection: true };
  }

  #fileResource(baseUrl: string, key: string, resource: StoredResource): WebDavResource {
    const href = joinPath(baseUrl, key);
    return {
      href,
      displayName: lastPathSegment(href),
      isCollection: false,
      contentLength: resource.body.byteLength,
      etag: resource.etag,
      lastModified: resource.lastModified,
      ...(resource.contentType === undefined ? {} : { contentType: resource.contentType }),
    };
  }

  #nextEtag(): string {
    this.#etagCounter += 1;
    return `"mem-${this.#etagCounter}"`;
  }
}
