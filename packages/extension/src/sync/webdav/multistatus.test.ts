import { describe, expect, it } from 'vitest';
import {
  countCollections,
  getResourceByHref,
  isMultistatusXml,
  parseMultistatus,
  parseMultistatusChildren,
  parseMultistatusCollection,
  requireResourceByHref,
  stableChildrenByHref,
} from './multistatus.js';
import { WebDavError } from './types.js';

const xml = (body: string): string =>
  `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${body}</D:multistatus>`;
const response = (href: string, prop: string, status = 'HTTP/1.1 200 OK'): string =>
  `<D:response><D:href>${href}</D:href><D:propstat><D:prop>${prop}</D:prop><D:status>${status}</D:status></D:propstat></D:response>`;
const collectionProp =
  '<D:displayname>root</D:displayname><D:resourcetype><D:collection/></D:resourcetype>';

describe('WebDAV multistatus parser', () => {
  it('parses standard server response', () => {
    /** @requirement FR-041 */
    const result = parseMultistatus(
      xml(
        response('/dav/', collectionProp) +
          response(
            '/dav/file.txt',
            '<D:displayname>file.txt</D:displayname><D:getcontenttype>text/plain</D:getcontenttype><D:getcontentlength>5</D:getcontentlength><D:getetag>"e"</D:getetag>',
          ),
      ),
      'https://host/dav/',
    );
    expect(result.collection.isCollection).toBe(true);
    expect(result.children[0]).toMatchObject({
      displayName: 'file.txt',
      contentType: 'text/plain',
      contentLength: 5,
      etag: '"e"',
    });
  });

  it('handles differing prefix', () => {
    const doc =
      '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>';
    expect(parseMultistatus(doc, 'https://host/dav/').collection.isCollection).toBe(true);
  });

  it('handles default namespace', () => {
    const doc =
      '<?xml version="1.0"?><multistatus xmlns="DAV:"><response><href>/dav/</href><propstat><prop><resourcetype><collection/></resourcetype></prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>';
    expect(parseMultistatus(doc, 'https://host/dav/').collection.href).toBe('https://host/dav/');
  });

  it('yields undefined missing optional props', () => {
    const result = parseMultistatus(
      xml(
        response('/dav/', '<D:resourcetype><D:collection/></D:resourcetype>') +
          response('/dav/a', '<D:resourcetype/>'),
      ),
      'https://host/dav/',
    );
    expect(result.children[0]?.etag).toBeUndefined();
    expect(result.children[0]?.contentType).toBeUndefined();
  });

  it('skips non-200 propstat', () => {
    const result = parseMultistatus(
      xml(
        response('/dav/', collectionProp) +
          response(
            '/dav/hidden',
            '<D:displayname>hidden</D:displayname>',
            'HTTP/1.1 404 Not Found',
          ),
      ),
      'https://host/dav/',
    );
    expect(result.children).toHaveLength(0);
  });

  it('throws parseError on malformed XML', () => {
    expect(() => parseMultistatus('<D:multistatus>', 'https://host/dav/')).toThrow(WebDavError);
  });

  it('parses RFC 1123 lastModified', () => {
    const result = parseMultistatus(
      xml(
        response('/dav/', collectionProp) +
          response(
            '/dav/a',
            '<D:getlastmodified>Wed, 21 Oct 2015 07:28:00 GMT</D:getlastmodified>',
          ),
      ),
      'https://host/dav/',
    );
    expect(result.children[0]?.lastModified).toBe(Date.parse('Wed, 21 Oct 2015 07:28:00 GMT'));
  });

  it('parses integer contentLength', () => {
    const result = parseMultistatus(
      xml(
        response('/dav/', collectionProp) +
          response('/dav/a', '<D:getcontentlength>42</D:getcontentlength>'),
      ),
      'https://host/dav/',
    );
    expect(result.children[0]?.contentLength).toBe(42);
  });

  it('sets collection true for collection tag', () => {
    expect(
      parseMultistatus(xml(response('/dav/', collectionProp)), 'https://host/dav/').collection
        .isCollection,
    ).toBe(true);
  });

  it('preserves response ordering for children', () => {
    const result = parseMultistatus(
      xml(
        response('/dav/', collectionProp) +
          response('/dav/a', '<D:displayname>a</D:displayname>') +
          response('/dav/b', '<D:displayname>b</D:displayname>'),
      ),
      'https://host/dav/',
    );
    expect(result.children.map((child) => child.displayName)).toEqual(['a', 'b']);
  });
  it('exposes collection and children helpers', () => {
    const doc = xml(
      response('/dav/', collectionProp) +
        response('/dav/b', '<D:displayname>b</D:displayname>') +
        response('/dav/a', '<D:displayname>a</D:displayname>'),
    );
    const result = parseMultistatus(doc, 'https://host/dav/');
    expect(parseMultistatusCollection(doc, 'https://host/dav/').displayName).toBe('root');
    expect(parseMultistatusChildren(doc, 'https://host/dav/')).toHaveLength(2);
    expect(stableChildrenByHref(result).map((child) => child.displayName)).toEqual(['a', 'b']);
    expect(getResourceByHref(result, 'https://host/dav/a')?.displayName).toBe('a');
    expect(requireResourceByHref(result, 'https://host/dav/b').displayName).toBe('b');
    expect(countCollections(result)).toBe(1);
    expect(isMultistatusXml(doc)).toBe(true);
  });
});
