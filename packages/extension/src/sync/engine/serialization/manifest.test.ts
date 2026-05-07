import { describe, expect, it } from 'vitest';

import {
  deserializeManifest,
  emptyManifest,
  serializeManifest,
  type Manifest,
} from './manifest.js';
import { stringToBytes } from './wire-format.js';

describe('sync manifest serialization', () => {
  it('round-trips manifests', () => {
    /** @requirement FR-053 */
    const manifest: Manifest = {
      version: 1,
      generatedAt: 1,
      resources: { ann_1: { kind: 'annotation', etag: 'e1', lastModified: 2 } },
    };
    expect(deserializeManifest(serializeManifest(manifest).bytes)).toEqual({
      ok: true,
      value: manifest,
    });
  });

  it('rejects unknown versions', () => {
    /** @requirement FR-061 */
    const result = deserializeManifest(
      stringToBytes(JSON.stringify({ version: 2, generatedAt: 1, resources: {} })),
    );
    expect(result.ok ? '' : result.error).toContain('version');
  });

  it('tolerates extra unknown fields', () => {
    /** @requirement FR-061 */
    const result = deserializeManifest(
      stringToBytes(JSON.stringify({ version: 1, generatedAt: 1, resources: {}, future: true })),
    );
    expect(result).toEqual({ ok: true, value: { version: 1, generatedAt: 1, resources: {} } });
  });

  it('accepts empty resources', () => {
    /** @requirement FR-053 */
    expect(deserializeManifest(serializeManifest(emptyManifest(5)).bytes)).toEqual({
      ok: true,
      value: { version: 1, generatedAt: 5, resources: {} },
    });
  });

  it('rejects malformed resource entries', () => {
    const result = deserializeManifest(
      stringToBytes(
        JSON.stringify({ version: 1, generatedAt: 1, resources: { x: { kind: 'bad' } } }),
      ),
    );
    expect(result.ok ? '' : result.error).toContain('resources.x.kind');
  });

  it('does not throw for invalid JSON', () => {
    expect(deserializeManifest(stringToBytes('{bad'))).toMatchObject({ ok: false });
  });

  it('rejects non-object manifests', () => {
    expect(deserializeManifest(stringToBytes('[]'))).toMatchObject({ ok: false });
  });

  it('rejects invalid generatedAt', () => {
    const result = deserializeManifest(
      stringToBytes(JSON.stringify({ version: 1, generatedAt: 'soon', resources: {} })),
    );
    expect(result.ok ? '' : result.error).toContain('generatedAt');
  });

  it('rejects non-object resources', () => {
    const result = deserializeManifest(
      stringToBytes(JSON.stringify({ version: 1, generatedAt: 1, resources: [] })),
    );
    expect(result.ok ? '' : result.error).toContain('resources');
  });

  it('rejects invalid resource etags', () => {
    const result = deserializeManifest(
      stringToBytes(
        JSON.stringify({
          version: 1,
          generatedAt: 1,
          resources: { x: { kind: 'annotation', etag: '', lastModified: 1 } },
        }),
      ),
    );
    expect(result.ok ? '' : result.error).toContain('etag');
  });

  it('rejects invalid resource lastModified', () => {
    const result = deserializeManifest(
      stringToBytes(
        JSON.stringify({
          version: 1,
          generatedAt: 1,
          resources: { x: { kind: 'annotation', etag: 'e', lastModified: 'late' } },
        }),
      ),
    );
    expect(result.ok ? '' : result.error).toContain('lastModified');
  });

  it('rejects invalid resource deleted flag', () => {
    const result = deserializeManifest(
      stringToBytes(
        JSON.stringify({
          version: 1,
          generatedAt: 1,
          resources: { x: { kind: 'annotation', etag: 'e', lastModified: 1, deleted: 'yes' } },
        }),
      ),
    );
    expect(result.ok ? '' : result.error).toContain('deleted');
  });
});
