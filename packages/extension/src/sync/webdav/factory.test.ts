import { describe, expect, it } from 'vitest';
import {
  createProductionWebDavAdapter,
  createTestWebDavAdapter,
  createWebDavAdapter,
  isInMemoryWebDavAdapter,
  isProductionWebDavAdapter,
  webDavAdapterModeLabel,
} from './factory.js';

describe('WebDAV adapter factory', () => {
  it('creates in-memory adapter for test mode', () => {
    expect(isInMemoryWebDavAdapter(createWebDavAdapter({ mode: 'test' }))).toBe(true);
  });

  it('creates real adapter for production mode', () => {
    expect(isProductionWebDavAdapter(createWebDavAdapter({ mode: 'production' }))).toBe(true);
  });

  it('passes insecure option to real adapter', async () => {
    const adapter = createWebDavAdapter({
      mode: 'production',
      allowInsecure: true,
      fetchImpl: async () => new Response('ok'),
    });
    await expect(
      adapter.get({ url: 'http://dav.example/', username: 'u', password: 'p' }, 'a'),
    ).resolves.toBeDefined();
  });
  it('exposes explicit production and test creators', () => {
    expect(webDavAdapterModeLabel(createProductionWebDavAdapter())).toBe('production');
    expect(webDavAdapterModeLabel(createTestWebDavAdapter())).toBe('test');
  });
  it('uses runtime test mode by default under unit tests', () => {
    expect(webDavAdapterModeLabel(createWebDavAdapter())).toBe('test');
  });
  it('labels external adapters as custom', () => {
    const custom = {
      testConnection: async () => ({ ok: true, latencyMs: 1 }),
      list: async () => {
        throw new Error('x');
      },
      get: async () => {
        throw new Error('x');
      },
      put: async () => {
        throw new Error('x');
      },
      delete: async () => undefined,
      mkcol: async () => undefined,
    };
    expect(webDavAdapterModeLabel(custom)).toBe('custom');
  });
});
