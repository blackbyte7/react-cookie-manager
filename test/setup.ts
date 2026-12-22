import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

/** Expire every cookie in jsdom's jar, for every path the tests use. */
export function clearCookieJar() {
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0]?.trim();
    if (!name) continue;
    for (const path of ['/', '/settings', '/settings/profile']) {
      document.cookie = `${name}=; Path=${path}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
      document.cookie = `${name}=; Path=${path}; Domain=example.com; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
      document.cookie = `${name}=; Path=${path}; Secure; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    }
  }
}

beforeEach(() => {
  if (typeof document === 'undefined') return; // tests that run in Node
  clearCookieJar();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});
