import {
  encodeValue,
  parseAllOccurrences,
  parseCookieHeader,
  pathMatches,
  serializeCookie,
} from './cookie';
import type { SerializeOptions, StorageMechanism } from './types';

export interface RemoveAttributes {
  path?: string | undefined;
  domain?: string | undefined;
}

/** A place where cookie name/value pairs live. Values are stored decoded. */
export interface Backend {
  readonly kind: StorageMechanism;
  readAll(): Record<string, string>;
  /** Returns `false` if the write didn't stick (the browser rejected it). */
  write(name: string, value: string, attrs: SerializeOptions): boolean;
  remove(name: string, attrs: RemoveAttributes): void;
}

const hasDocument = () => typeof document !== 'undefined';

export function createDocumentBackend(): Backend {
  return {
    kind: 'cookies',
    readAll: () => parseCookieHeader(document.cookie),
    write(name, value, attrs) {
      document.cookie = serializeCookie(name, value, attrs);
      // A cookie scoped to another path isn't visible from this page, so it can't be verified here.
      if (!pathMatches(attrs.path ?? '/', location.pathname)) return true;
      // Read back: the browser can reject a cookie silently (size, Secure, domain, prefix rules...).
      const expected = encodeValue(value);
      return parseAllOccurrences(document.cookie, name).includes(expected);
    },
    remove(name, { path, domain }) {
      // Prefix rules apply to deletions too, so __Host-/__Secure- deletes must carry Secure.
      const prefixed = /^__(host|secure)-/i.test(name);
      document.cookie = serializeCookie(name, '', {
        path: prefixed && /^__host-/i.test(name) ? '/' : (path ?? '/'),
        domain: /^__host-/i.test(name) ? undefined : domain,
        expires: 0,
        secure: prefixed || location.protocol === 'https:',
      });
    },
  };
}

const LS_PREFIX = 'rcm:c:';

interface StoredEntry {
  v: string;
  /** Expiry as epoch ms, or `null` for a session entry. */
  x: number | null;
}

/** Cookie emulation over `localStorage`, for browsers with cookies disabled. */
export function createLocalStorageBackend(storage: Storage): Backend {
  const read = (key: string): StoredEntry | undefined => {
    try {
      const raw = storage.getItem(key);
      if (raw === null) return undefined;
      const parsed = JSON.parse(raw) as Partial<StoredEntry>;
      if (typeof parsed.v !== 'string') return undefined;
      return { v: parsed.v, x: typeof parsed.x === 'number' ? parsed.x : null };
    } catch {
      return undefined;
    }
  };
  return {
    kind: 'localStorage',
    readAll() {
      const out: Record<string, string> = {};
      const now = Date.now();
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (!key?.startsWith(LS_PREFIX)) continue;
        const entry = read(key);
        if (!entry) continue;
        if (entry.x !== null && entry.x <= now) {
          storage.removeItem(key);
          continue;
        }
        out[key.slice(LS_PREFIX.length)] = entry.v;
      }
      return out;
    },
    write(name, value, attrs) {
      const expiresAt =
        attrs.maxAge !== undefined
          ? Date.now() + attrs.maxAge * 1000
          : attrs.expires !== undefined
            ? new Date(attrs.expires).getTime()
            : null;
      try {
        if (expiresAt !== null && expiresAt <= Date.now()) {
          storage.removeItem(LS_PREFIX + name);
        } else {
          storage.setItem(
            LS_PREFIX + name,
            JSON.stringify({ v: value, x: expiresAt } satisfies StoredEntry),
          );
        }
        return true;
      } catch {
        return false;
      }
    },
    remove(name) {
      try {
        storage.removeItem(LS_PREFIX + name);
      } catch {
        // ignore
      }
    },
  };
}

export function createMemoryBackend(initial: Record<string, string> = {}): Backend {
  const jar = new Map<string, { v: string; x: number | null }>(
    Object.entries(initial).map(([k, v]) => [k, { v, x: null }]),
  );
  return {
    kind: 'memory',
    readAll() {
      const now = Date.now();
      const out: Record<string, string> = {};
      for (const [k, { v, x }] of jar) {
        if (x !== null && x <= now) jar.delete(k);
        else out[k] = v;
      }
      return out;
    },
    write(name, value, attrs) {
      const x =
        attrs.maxAge !== undefined
          ? Date.now() + attrs.maxAge * 1000
          : attrs.expires !== undefined
            ? new Date(attrs.expires).getTime()
            : null;
      if (x !== null && x <= Date.now()) jar.delete(name);
      else jar.set(name, { v: value, x });
      return true;
    },
    remove(name) {
      jar.delete(name);
    },
  };
}

/** `true` if the browser accepts and returns cookies on this page. */
export function cookiesWork(): boolean {
  if (!hasDocument()) return false;
  if (typeof navigator !== 'undefined' && !navigator.cookieEnabled) return false;
  try {
    const probe = `rcm_probe_${Math.random().toString(36).slice(2, 8)}`;
    document.cookie = `${probe}=1; Path=/; SameSite=Strict`;
    const ok = document.cookie.includes(`${probe}=1`);
    document.cookie = `${probe}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    return ok;
  } catch {
    return false;
  }
}

export function usableLocalStorage(): Storage | undefined {
  try {
    if (typeof window === 'undefined') return undefined;
    const storage = window.localStorage;
    const key = '__rcm_probe__';
    storage.setItem(key, '1');
    storage.removeItem(key);
    return storage;
  } catch {
    return undefined;
  }
}
