// @requirement FR-014 FR-015 FR-155 FR-156 FR-163

import type { DocumentId, Iso8601 } from './ids.js';

export interface DocumentRef {
  readonly id: DocumentId;
  readonly url: string;
  readonly canonicalUrl: string;
  readonly title: string;
  readonly createdAt: Iso8601;
  readonly updatedAt: Iso8601;
}

export const canonicalizeUrl = (raw: string): string => {
  const url = new URL(raw);
  url.protocol = url.protocol.toLowerCase();
  url.hostname = url.hostname.toLowerCase();
  url.hash = '';

  const sortedParams = [...url.searchParams.entries()].sort(
    ([leftKey, leftValue], [rightKey, rightValue]) => {
      const keyOrder = leftKey.localeCompare(rightKey);
      return keyOrder === 0 ? leftValue.localeCompare(rightValue) : keyOrder;
    },
  );
  url.search = '';
  for (const [key, value] of sortedParams) {
    url.searchParams.append(key, value);
  }

  if (url.pathname.length > 1) {
    url.pathname = url.pathname.replace(/\/+$/u, '') || '/';
  }

  return url.toString();
};
