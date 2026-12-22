import {
  type CookieJar,
  createCookieMap,
  encodeValue,
  parseAllOccurrences,
  parseCookieHeader,
  parseCookieJar,
  serializeCookie,
} from './cookie';
import type { SerializeOptions, StorageMechanism } from './types';

export interface RemoveAttributes {
  path?: string | undefined;
  domain?: string | undefined;
  secure?: boolean | undefined;
  /** Partitioned cookies are a separate jar: only a Partitioned delete reaches them. */
  partitioned?: boolean | undefined;
}

/** A place where cookie name/value pairs live. Values are stored decoded. */
export interface Backend {
  readonly kind: StorageMechanism;
  readAll(): Record<string, string>;
  /** Like `readAll`, plus sizes measured from what is really sent. Derived from `readAll` if missing. */
  readJar?(): CookieJar;
  /**
   * `true` if the value was stored, `false` if it was rejected, `'unreadable'` if it was accepted
   * for a path this page can't read, so it can't be confirmed.
   */
  write(name: string, value: string, attrs: SerializeOptions): boolean | 'unreadable';
  remove(name: string, attrs: RemoveAttributes): void;
}

const hasDocument = () => typeof document !== 'undefined';

const randomProbeName = () => `rcm_probe_${Math.random().toString(36).slice(2, 8)}`;

/**
 * Can this page read cookies scoped to `path`? `location.pathname` can't answer that: Chromium
 * matches `document.cookie` against the URL the document was loaded from, so after `pushState` the
 * two differ. A short-lived probe cookie gives the browser's real answer.
 */
function canReadPath(path: string, secure: boolean | undefined): boolean {
  const probe = randomProbeName();
  document.cookie = serializeCookie(probe, '1', { path, secure, maxAge: 10 });
  const readable = parseAllOccurrences(document.cookie, probe).length > 0;
  document.cookie = serializeCookie(probe, '', { path, secure, expires: 0 });
  return readable;
}

export function createDocumentBackend(): Backend {
  return {
    kind: 'cookies',
    readAll: () => parseCookieHeader(document.cookie),
    readJar: () => parseCookieJar(document.cookie),
    write(name, value, attrs) {
      document.cookie = serializeCookie(name, value, attrs);
      // Read back: the browser can reject a cookie silently (size, Secure, domain, prefix rules...).
      if (parseAllOccurrences(document.cookie, name).includes(encodeValue(value))) return true;
      const path = attrs.path ?? '/';
      return path !== '/' && !canReadPath(path, attrs.secure) ? 'unreadable' : false;
    },
    remove(name, { path, domain, secure, partitioned }) {
      // Prefix rules apply to deletions too, so __Host-/__Secure- deletes must carry Secure.
      const prefixed = /^__(host|secure)-/i.test(name);
      document.cookie = serializeCookie(name, '', {
        path: prefixed && /^__host-/i.test(name) ? '/' : (path ?? '/'),
        domain: /^__host-/i.test(name) ? undefined : domain,
        expires: 0,
        secure:
          prefixed || partitioned === true || secure === true || location.protocol === 'https:',
        partitioned,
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
      const out = createCookieMap();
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
      const out = createCookieMap();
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
    const probe = randomProbeName();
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
