import { WebDavError } from './types.js';

export type UrlValidationOptions = { readonly allowInsecure?: boolean };
export type UrlValidationResult =
  | { readonly ok: true; readonly normalized: string }
  | { readonly ok: false; readonly error: WebDavError };

const trailingSlash = (value: string): string => (value.endsWith('/') ? value : `${value}/`);

export const validateBaseUrl = (
  url: string,
  { allowInsecure = false }: UrlValidationOptions = {},
): UrlValidationResult => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (cause) {
    return {
      ok: false,
      error: new WebDavError('invalidUrl', 'WebDAV URL is not valid', { cause }),
    };
  }
  if (parsed.hash.length > 0) {
    return {
      ok: false,
      error: new WebDavError('invalidUrl', 'WebDAV URL must not include a fragment'),
    };
  }
  if (parsed.protocol !== 'https:' && !(allowInsecure && parsed.protocol === 'http:')) {
    return {
      ok: false,
      error: new WebDavError(
        'invalidUrl',
        'WebDAV URL must use https unless insecure mode is enabled',
      ),
    };
  }
  parsed.pathname = trailingSlash(parsed.pathname);
  parsed.hash = '';
  return { ok: true, normalized: parsed.toString() };
};

const splitPath = (path: string): readonly string[] =>
  path
    .replace(/^\/+/, '')
    .split('/')
    .filter((segment) => segment.length > 0);

const normalizeRelativeSegments = (relativePath: string): readonly string[] => {
  const output: string[] = [];
  for (const raw of splitPath(relativePath)) {
    const decoded = decodeURIComponent(raw);
    if (decoded === '.') continue;
    if (decoded === '..') {
      if (output.length === 0) throw new WebDavError('invalidUrl', 'WebDAV path escapes base URL');
      output.pop();
      continue;
    }
    output.push(decoded);
  }
  return output;
};

const encodeSegment = (segment: string): string =>
  encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

export const joinPath = (baseUrl: string, relativePath: string): string => {
  const base = new URL(baseUrl);
  const basePath = trailingSlash(base.pathname);
  const relativeSegments = normalizeRelativeSegments(relativePath);
  // Decision: leading slashes in a WebDAV resource path are treated as relative to the configured base.
  const encoded = relativeSegments.map(encodeSegment).join('/');
  base.pathname = encoded.length === 0 ? basePath : `${basePath}${encoded}`;
  base.hash = '';
  return base.toString();
};

export const lastPathSegment = (href: string): string => {
  const parsed = new URL(href, 'https://invalid.local/');
  const path = parsed.pathname.endsWith('/') ? parsed.pathname.slice(0, -1) : parsed.pathname;
  const segment = path.slice(path.lastIndexOf('/') + 1);
  return decodeURIComponent(segment);
};

export const normalizeHref = (href: string, baseUrl: string): string => {
  const parsed = new URL(href, baseUrl);
  parsed.hash = '';
  return parsed.toString();
};

export const pathKey = (path: string): string => {
  const segments = normalizeRelativeSegments(path);
  return `/${segments.join('/')}`;
};

export const parentPathKey = (path: string): string => {
  const key = pathKey(path);
  if (key === '/') return '/';
  const parent = key.slice(0, key.lastIndexOf('/'));
  return parent.length === 0 ? '/' : parent;
};

export const isDirectChild = (parent: string, child: string): boolean => {
  const parentKey = pathKey(parent);
  const childKey = pathKey(child);
  if (parentKey === childKey) return false;
  return parentPathKey(childKey) === parentKey;
};
