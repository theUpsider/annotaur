import type { WebDavCredentials } from './types.js';

const utf8ToBinary = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return binary;
};

const base64Encode = (value: string): string => {
  const btoaImpl = globalThis.btoa;
  if (typeof btoaImpl === 'function') return btoaImpl(utf8ToBinary(value));
  return Buffer.from(value, 'utf8').toString('base64');
};

export const basicAuthHeader = (username: string, password: string): string =>
  `Basic ${base64Encode(`${username}:${password}`)}`;

export const safeMaskCreds = (
  creds: WebDavCredentials,
): { readonly url: string; readonly username: '***'; readonly password: '***' } => ({
  url: creds.url,
  username: '***',
  password: '***',
});

export const credentialUrl = (creds: WebDavCredentials): string => safeMaskCreds(creds).url;

export const hasCredentials = (creds: WebDavCredentials): boolean =>
  creds.url.trim().length > 0 && creds.username.length >= 0 && creds.password.length >= 0;

export const credentialSummary = (
  creds: WebDavCredentials,
): { readonly url: string; readonly hasUsername: boolean; readonly hasPassword: boolean } => ({
  url: creds.url,
  hasUsername: creds.username.length > 0,
  hasPassword: creds.password.length > 0,
});

export const authorizationHeaders = (creds: WebDavCredentials): Headers => {
  const headers = new Headers();
  headers.set('Authorization', basicAuthHeader(creds.username, creds.password));
  return headers;
};
