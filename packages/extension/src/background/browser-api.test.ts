import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockBrowser } from '../../tests/fixtures/mock-browser.js';

vi.mock('webextension-polyfill', () => ({ default: createMockBrowser() }));

describe('browser api detection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefers browser global when available', async () => {
    /** @requirement FR-123 */
    const { globalBrowserApi } = await import('./browser-api.js');
    const api = createMockBrowser();
    vi.stubGlobal('browser', api);

    expect(globalBrowserApi()).toBe(api);
  });

  it('falls back to chrome global when browser is unavailable', async () => {
    /** @requirement FR-123 */
    const { globalBrowserApi } = await import('./browser-api.js');
    const api = createMockBrowser();
    vi.stubGlobal('browser', undefined);
    vi.stubGlobal('chrome', api);

    expect(globalBrowserApi()).toBe(api);
  });

  it('falls back to the polyfill import without globals', async () => {
    /** @requirement FR-123 */
    const { globalBrowserApi } = await import('./browser-api.js');
    vi.stubGlobal('browser', undefined);
    vi.stubGlobal('chrome', undefined);

    expect(globalBrowserApi()).toHaveProperty('runtime');
  });
});
