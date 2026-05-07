import { describe, expect, it } from 'vitest';

import { annotation, documentRef } from '../../../../tests/fixtures/messages.js';
import {
  bytesToString,
  deserializeAnnotation,
  deserializeDocument,
  serializeAnnotation,
  serializeDocument,
  stringToBytes,
} from './wire-format.js';

describe('sync wire format', () => {
  it('round-trips annotations', () => {
    /** @requirement FR-052 */
    expect(deserializeAnnotation(serializeAnnotation(annotation).bytes)).toEqual({
      ok: true,
      value: annotation,
    });
  });

  it('round-trips documents', () => {
    /** @requirement FR-053 */
    expect(deserializeDocument(serializeDocument(documentRef).bytes)).toEqual({
      ok: true,
      value: documentRef,
    });
  });

  it('sets JSON content type', () => {
    expect(serializeAnnotation(annotation).contentType).toBe('application/json');
    expect(serializeDocument(documentRef).contentType).toBe('application/json');
  });

  it('rejects unknown annotation version', () => {
    const result = deserializeAnnotation(
      stringToBytes(JSON.stringify({ version: 2, kind: 'annotation', value: annotation })),
    );
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? '' : result.error).toContain('version');
  });

  it('rejects unknown document version', () => {
    const result = deserializeDocument(
      stringToBytes(JSON.stringify({ version: 9, kind: 'document', value: documentRef })),
    );
    expect(result).toMatchObject({ ok: false });
  });

  it('rejects missing annotation fields with paths', () => {
    const { id: _id, ...missing } = annotation;
    const result = deserializeAnnotation(
      stringToBytes(JSON.stringify({ version: 1, kind: 'annotation', value: missing })),
    );
    expect(result.ok ? '' : result.error).toContain('value.id');
  });

  it('rejects missing document fields with paths', () => {
    const { canonicalUrl: _canonicalUrl, ...missing } = documentRef;
    const result = deserializeDocument(
      stringToBytes(JSON.stringify({ version: 1, kind: 'document', value: missing })),
    );
    expect(result.ok ? '' : result.error).toContain('value.canonicalUrl');
  });

  it('rejects wrong annotation kind envelope', () => {
    const result = deserializeAnnotation(serializeDocument(documentRef).bytes);
    expect(result.ok ? '' : result.error).toContain('kind');
  });

  it('rejects wrong document kind envelope', () => {
    const result = deserializeDocument(serializeAnnotation(annotation).bytes);
    expect(result.ok ? '' : result.error).toContain('kind');
  });

  it('does not throw for invalid JSON', () => {
    expect(deserializeAnnotation(stringToBytes('{bad'))).toMatchObject({ ok: false });
  });

  it('keeps ArrayBuffer string conversion idempotent', () => {
    const source = JSON.stringify({ hello: 'world', n: 2 });
    expect(bytesToString(stringToBytes(source))).toBe(source);
  });
});
