import { canonicalizeUrl as sharedCanonicalizeUrl } from '@shared/document.js';

export const canonicalizeContentUrl = (raw: string): string => {
  try {
    return sharedCanonicalizeUrl(raw);
  } catch {
    const url = new URL(raw);
    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.toLowerCase();
    url.hash = '';
    if (url.pathname.length > 1) {
      url.pathname = url.pathname.replace(/\/+$/u, '');
    }
    return url.toString();
  }
};
