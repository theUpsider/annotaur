import { describe, expect, it } from 'vitest';

import {
  annotationPath,
  documentPath,
  manifestPath,
  parseRemotePath,
  rootPath,
  tombstonePath,
} from './paths.js';

describe('sync engine paths', () => {
  it('builds root and manifest paths', () => {
    /** @requirement FR-051 */
    expect(rootPath()).toBe('annotaur/');
    expect(manifestPath()).toBe('annotaur/manifest.json');
  });

  it('builds annotation paths', () => {
    /** @requirement FR-052 */
    expect(annotationPath('ann_1')).toBe('annotaur/annotations/ann_1.json');
  });

  it('builds document paths', () => {
    /** @requirement FR-053 */
    expect(documentPath('doc_1')).toBe('annotaur/documents/doc_1.json');
  });

  it('builds tombstone paths', () => {
    /** @requirement FR-056 */
    expect(tombstonePath('ann_1')).toBe('annotaur/tombstones/ann_1.json');
  });

  it('parses supported resource paths', () => {
    /** @requirement FR-053 */
    expect(parseRemotePath('/annotaur/annotations/ann_1.json')).toEqual({
      kind: 'annotation',
      id: 'ann_1',
    });
    expect(parseRemotePath('annotaur/documents/doc_1.json')).toEqual({
      kind: 'document',
      id: 'doc_1',
    });
    expect(parseRemotePath('annotaur/tombstones/ann_1.json')).toEqual({
      kind: 'tombstone',
      id: 'ann_1',
    });
  });

  it('returns null for unknown shapes', () => {
    /** @requirement FR-053 */
    expect(parseRemotePath('annotaur/unknown/x.json')).toBeNull();
    expect(parseRemotePath('annotaur/annotations/x.txt')).toBeNull();
    expect(parseRemotePath('annotaur/annotations/nested/x.json')).toBeNull();
  });

  it('rejects path traversal ids', () => {
    /** @requirement FR-053 */
    expect(() => annotationPath('../secret')).toThrow('unsafe');
    expect(parseRemotePath('annotaur/annotations/..%2Fsecret.json')).toBeNull();
  });
});
