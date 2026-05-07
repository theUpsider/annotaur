import { WebDavError, type WebDavListResult, type WebDavResource } from './types.js';
import { joinPath, lastPathSegment, normalizeHref } from './url.js';

type ParsedProp = {
  readonly href: string;
  readonly displayName?: string;
  readonly isCollection: boolean;
  readonly contentType?: string;
  readonly contentLength?: number;
  readonly etag?: string;
  readonly lastModified?: number;
};

const elementChildren = (node: Element): readonly Element[] => Array.from(node.children);

const localNameIs = (node: Element, name: string): boolean => node.localName.toLowerCase() === name;

const firstChildElement = (node: Element, name: string): Element | undefined =>
  elementChildren(node).find((child) => localNameIs(child, name));

const childText = (node: Element, name: string): string | undefined => {
  const child = firstChildElement(node, name);
  const text = child?.textContent?.trim();
  return text === undefined || text.length === 0 ? undefined : text;
};

const hasChildElement = (node: Element, name: string): boolean =>
  firstChildElement(node, name) !== undefined;

const isStatusOk = (status: string | undefined): boolean =>
  status === undefined ? false : /^HTTP\/\d(?:\.\d)?\s+200\b/i.test(status.trim());

const parseLength = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseDate = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseHref = (href: string, baseUrl: string): string => {
  const decoded = decodeURIComponent(href.trim());
  if (/^https?:\/\//i.test(decoded)) return normalizeHref(decoded, baseUrl);
  if (decoded.startsWith('/')) return normalizeHref(decoded, new URL(baseUrl).origin);
  return joinPath(baseUrl, decoded);
};

const responseElements = (doc: Document): readonly Element[] =>
  Array.from(doc.getElementsByTagName('*')).filter((node) => localNameIs(node, 'response'));

const okProp = (response: Element): Element | undefined => {
  for (const propstat of elementChildren(response).filter((child) =>
    localNameIs(child, 'propstat'),
  )) {
    if (!isStatusOk(childText(propstat, 'status'))) continue;
    const prop = firstChildElement(propstat, 'prop');
    if (prop !== undefined) return prop;
  }
  return undefined;
};

const parseResponse = (response: Element, baseUrl: string): ParsedProp | undefined => {
  const hrefText = childText(response, 'href');
  const prop = okProp(response);
  if (hrefText === undefined || prop === undefined) return undefined;
  const resourceType = firstChildElement(prop, 'resourcetype');
  return {
    href: parseHref(hrefText, baseUrl),
    isCollection: resourceType === undefined ? false : hasChildElement(resourceType, 'collection'),
    ...optional('displayName', childText(prop, 'displayname')),
    ...optional('contentType', childText(prop, 'getcontenttype')),
    ...optional('contentLength', parseLength(childText(prop, 'getcontentlength'))),
    ...optional('etag', childText(prop, 'getetag')),
    ...optional('lastModified', parseDate(childText(prop, 'getlastmodified'))),
  };
};

const toResource = (parsed: ParsedProp): WebDavResource => ({
  href: parsed.href,
  displayName: parsed.displayName ?? lastPathSegment(parsed.href),
  isCollection: parsed.isCollection,
  ...(parsed.contentType === undefined ? {} : { contentType: parsed.contentType }),
  ...(parsed.contentLength === undefined ? {} : { contentLength: parsed.contentLength }),
  ...(parsed.etag === undefined ? {} : { etag: parsed.etag }),
  ...(parsed.lastModified === undefined ? {} : { lastModified: parsed.lastModified }),
});

const parseXml = (xml: string): Document => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const parserErrors = doc.getElementsByTagName('parsererror');
  if (parserErrors.length > 0)
    throw new WebDavError('parseError', 'WebDAV multistatus XML is malformed');
  return doc;
};

const pathname = (href: string): string => new URL(href).pathname.replace(/\/$/, '');

const isCollectionForBase = (resource: WebDavResource, baseUrl: string): boolean => {
  const resourcePath = pathname(resource.href);
  const basePath = pathname(baseUrl);
  return (
    resourcePath === basePath || basePath.startsWith(`${resourcePath}/`) || resource.isCollection
  );
};

export const parseMultistatus = (xml: string, baseUrl: string): WebDavListResult => {
  const doc = parseXml(xml);
  const parsed = responseElements(doc)
    .map((response) => parseResponse(response, baseUrl))
    .filter((resource): resource is ParsedProp => resource !== undefined)
    .map(toResource);
  if (parsed.length === 0)
    throw new WebDavError('parseError', 'WebDAV multistatus did not include resources');
  const collectionIndex = parsed.findIndex((resource) => isCollectionForBase(resource, baseUrl));
  const selectedIndex = collectionIndex < 0 ? 0 : collectionIndex;
  const collection = parsed[selectedIndex];
  if (collection === undefined)
    throw new WebDavError('parseError', 'WebDAV multistatus collection is missing');
  const children = parsed.filter((_, index) => index !== selectedIndex);
  return { collection, children };
};

export const multistatusPropfindBody = (): string =>
  '<?xml version="1.0"?><D:propfind xmlns:D="DAV:"><D:prop><D:displayname/><D:resourcetype/><D:getcontenttype/><D:getcontentlength/><D:getetag/><D:getlastmodified/></D:prop></D:propfind>';

export const connectionPropfindBody = (): string =>
  '<?xml version="1.0"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>';

export const parseMultistatusChildren = (xml: string, baseUrl: string): readonly WebDavResource[] =>
  parseMultistatus(xml, baseUrl).children;

export const parseMultistatusCollection = (xml: string, baseUrl: string): WebDavResource =>
  parseMultistatus(xml, baseUrl).collection;

export const isMultistatusXml = (xml: string): boolean => {
  const trimmed = xml.trim();
  if (trimmed.length === 0) return false;
  try {
    const doc = parseXml(trimmed);
    return Array.from(doc.getElementsByTagName('*')).some((node) =>
      localNameIs(node, 'multistatus'),
    );
  } catch {
    return false;
  }
};

export const resourceSortKey = (resource: WebDavResource): string =>
  `${resource.isCollection ? '0' : '1'}:${new URL(resource.href).pathname}`;

export const stableChildrenByHref = (result: WebDavListResult): readonly WebDavResource[] =>
  [...result.children].sort((left, right) =>
    resourceSortKey(left).localeCompare(resourceSortKey(right)),
  );

export const getResourceByHref = (
  result: WebDavListResult,
  href: string,
): WebDavResource | undefined =>
  [result.collection, ...result.children].find((resource) => resource.href === href);

export const requireResourceByHref = (result: WebDavListResult, href: string): WebDavResource => {
  const resource = getResourceByHref(result, href);
  if (resource === undefined)
    throw new WebDavError('parseError', 'WebDAV multistatus resource is missing');
  return resource;
};

export const countCollections = (result: WebDavListResult): number =>
  [result.collection, ...result.children].filter((resource) => resource.isCollection).length;

const optional = <Key extends string, Value>(
  key: Key,
  value: Value | undefined,
): { readonly [K in Key]?: Value } =>
  (value === undefined ? {} : { [key]: value }) as { readonly [K in Key]?: Value };
