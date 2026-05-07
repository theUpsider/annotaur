import { InMemoryWebDavAdapter } from './in-memory-adapter.js';
import { RealWebDavAdapter } from './webdav-adapter.js';
import type { WebDavAdapter, WebDavAdapterFactoryOptions } from './types.js';

const runtimeMode = (): 'production' | 'test' => {
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') return 'test';
  return 'production';
};

export const createWebDavAdapter = (options: WebDavAdapterFactoryOptions = {}): WebDavAdapter => {
  const mode = options.mode ?? runtimeMode();
  if (mode === 'test') return new InMemoryWebDavAdapter();
  return new RealWebDavAdapter({
    allowInsecure: options.allowInsecure,
    fetchImpl: options.fetchImpl,
  });
};

export const isProductionWebDavAdapter = (adapter: WebDavAdapter): adapter is RealWebDavAdapter =>
  adapter instanceof RealWebDavAdapter;

export const isInMemoryWebDavAdapter = (adapter: WebDavAdapter): adapter is InMemoryWebDavAdapter =>
  adapter instanceof InMemoryWebDavAdapter;

export const createProductionWebDavAdapter = (
  options: WebDavAdapterFactoryOptions = {},
): WebDavAdapter =>
  createWebDavAdapter({
    ...options,
    mode: 'production',
  });

export const createTestWebDavAdapter = (): WebDavAdapter =>
  createWebDavAdapter({
    mode: 'test',
  });

export const webDavAdapterModeLabel = (
  adapter: WebDavAdapter,
): 'production' | 'test' | 'custom' => {
  if (isProductionWebDavAdapter(adapter)) return 'production';
  if (isInMemoryWebDavAdapter(adapter)) return 'test';
  return 'custom';
};
