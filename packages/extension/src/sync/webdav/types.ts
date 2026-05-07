export type WebDavCredentials = {
  readonly url: string;
  readonly username: string;
  readonly password: string;
};

export type WebDavResource = {
  readonly href: string;
  readonly displayName: string;
  readonly isCollection: boolean;
  readonly contentType?: string;
  readonly contentLength?: number;
  readonly etag?: string;
  readonly lastModified?: number;
};

export type WebDavListResult = {
  readonly collection: WebDavResource;
  readonly children: readonly WebDavResource[];
};

export type WebDavWriteResult = {
  readonly etag?: string;
  readonly href: string;
};

export type WebDavGetResult = {
  readonly body: ArrayBuffer;
  readonly etag?: string;
  readonly lastModified?: number;
  readonly contentType?: string;
};

export type WebDavTestResult = {
  readonly ok: boolean;
  readonly latencyMs: number;
  readonly serverHeader?: string;
  readonly davCompliance?: readonly string[];
  readonly error?: WebDavError;
};

export type WebDavErrorCode =
  | 'network'
  | 'timeout'
  | 'auth'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'precondition'
  | 'quota'
  | 'methodNotAllowed'
  | 'serverError'
  | 'parseError'
  | 'invalidUrl';

export type WebDavErrorOptions = {
  readonly status?: number | undefined;
  readonly cause?: unknown;
};

export class WebDavError extends Error {
  readonly code: WebDavErrorCode;
  readonly status: number | undefined;
  override readonly cause: unknown;

  constructor(code: WebDavErrorCode, message: string, opts: WebDavErrorOptions = {}) {
    super(message);
    this.name = 'WebDavError';
    this.code = code;
    this.status = opts.status;
    this.cause = opts.cause;
  }
}

export type WebDavRequestOpts = {
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number | undefined;
};

export type WebDavPutOpts = WebDavRequestOpts & {
  readonly ifMatch?: string;
  readonly ifNoneMatch?: string;
  readonly contentType?: string;
};

export type WebDavDeleteOpts = WebDavRequestOpts & {
  readonly ifMatch?: string;
};

export interface WebDavAdapter {
  testConnection(creds: WebDavCredentials, opts?: WebDavRequestOpts): Promise<WebDavTestResult>;
  list(creds: WebDavCredentials, path: string, opts?: WebDavRequestOpts): Promise<WebDavListResult>;
  get(creds: WebDavCredentials, path: string, opts?: WebDavRequestOpts): Promise<WebDavGetResult>;
  put(
    creds: WebDavCredentials,
    path: string,
    body: ArrayBuffer | string,
    opts?: WebDavPutOpts,
  ): Promise<WebDavWriteResult>;
  delete(creds: WebDavCredentials, path: string, opts?: WebDavDeleteOpts): Promise<void>;
  mkcol(creds: WebDavCredentials, path: string, opts?: WebDavRequestOpts): Promise<void>;
}

export type WebDavFactoryMode = 'production' | 'test';

export type WebDavAdapterFactoryOptions = {
  readonly mode?: WebDavFactoryMode;
  readonly allowInsecure?: boolean | undefined;
  readonly fetchImpl?: WebDavFetch | undefined;
};

export type WebDavFetch = (
  input: string,
  init: {
    readonly method: string;
    readonly headers: Headers;
    readonly body?: BodyInit | undefined;
    readonly signal?: AbortSignal | undefined;
    readonly redirect?: RequestRedirect | undefined;
  },
) => Promise<Response>;

export type WebDavRequestRetry = {
  readonly maxAttempts?: number;
  readonly baseMs?: number;
  readonly rng?: (() => number) | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
};

export type WebDavRawRequestOptions = WebDavRequestOpts & {
  readonly creds: WebDavCredentials;
  readonly body?: BodyInit | undefined;
  readonly headers?: HeadersInit | undefined;
  readonly retry?: WebDavRequestRetry | undefined;
  readonly fetchImpl?: WebDavFetch | undefined;
};

export type WebDavRawResponse = {
  readonly status: number;
  readonly headers: Headers;
  readonly body: ArrayBuffer;
};
