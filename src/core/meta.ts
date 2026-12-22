import { MAX_COOKIE_LIFETIME_SECONDS } from './cookie';
import type { CookieCategory, SameSite } from './types';

/**
 * What this app knows about a cookie it wrote. `document.cookie` only gives back names and values,
 * so everything else has to be remembered.
 */
export interface CookieMeta {
  name: string;
  path: string;
  /** Without a leading dot. `undefined` for host-only cookies. */
  domain?: string | undefined;
  category: CookieCategory;
  secure: boolean;
  sameSite: SameSite;
  partitioned: boolean;
  expiresAt: number | null;
  encrypted: boolean;
  updatedAt: number;
  /** `false` if the page that wrote it couldn't read it back (it's scoped to another path). */
  readable: boolean;
}

/** Browsers identify a cookie by name, domain and path, so one name can have several entries. */
type Scope = Pick<CookieMeta, 'name' | 'path' | 'domain'>;

const STORAGE_KEY = 'rcm:meta';
/** Max-Age is rounded up to full seconds, so a cookie can outlive `expiresAt` by a moment. */
const EXPIRY_GRACE_MS = 2000;

// None of the parts can contain ";".
const keyOf = ({ name, path, domain }: Scope) => `${name};${domain ?? ''};${path}`;

export const normalizeDomain = (domain: string | undefined): string | undefined =>
  domain?.replace(/^\./, '').toLowerCase();

const CATEGORIES: readonly unknown[] = ['essential', 'functional', 'analytics', 'marketing'];

const isMeta = (value: unknown): value is CookieMeta => {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.name === 'string' &&
    typeof m.path === 'string' &&
    (m.domain === undefined || typeof m.domain === 'string') &&
    CATEGORIES.includes(m.category) &&
    (m.expiresAt === null || typeof m.expiresAt === 'number') &&
    typeof m.updatedAt === 'number'
  );
};

export type MetaStore = ReturnType<typeof createMetaStore>;

/**
 * Cookie metadata, shared between tabs through `localStorage`. Every change re-reads the stored
 * version first, so tabs add to each other's entries instead of overwriting them.
 */
export function createMetaStore(storage: Storage | undefined, onError: (cause: unknown) => void) {
  let entries = new Map<string, CookieMeta>();
  let lastRead: string | null = null;

  /** Load what other tabs stored. Returns `true` if it differs from what we had. */
  const reload = (): boolean => {
    if (!storage) return false;
    let stored: string | null;
    try {
      stored = storage.getItem(STORAGE_KEY);
    } catch {
      return false;
    }
    if (stored === lastRead) return false;
    lastRead = stored;
    entries = new Map();
    try {
      const parsed: unknown = JSON.parse(stored ?? '[]');
      if (Array.isArray(parsed))
        for (const m of parsed) if (isMeta(m)) entries.set(keyOf(m), { ...m });
    } catch {
      // Corrupt metadata only loses what we knew about attributes, never cookies.
    }
    return true;
  };

  const change = (mutate: () => void) => {
    reload();
    mutate();
    if (!storage) return;
    try {
      const next = JSON.stringify([...entries.values()]);
      if (next === lastRead) return;
      storage.setItem(STORAGE_KEY, next);
      lastRead = next;
    } catch (cause) {
      onError(cause);
    }
  };

  /** All entries for a name, the one this page most likely reads first (readable, longest path). */
  const all = (name: string): CookieMeta[] =>
    [...entries.values()]
      .filter((m) => m.name === name)
      .sort((a, b) => Number(b.readable) - Number(a.readable) || b.path.length - a.path.length);

  reload();

  return {
    reload,
    all,
    get: (name: string): CookieMeta | undefined => all(name)[0],
    names: (): Set<string> => new Set([...entries.values()].map((m) => m.name)),
    set: (meta: CookieMeta) => {
      change(() => entries.set(keyOf(meta), meta));
    },
    delete: (scopes: readonly Scope[]) => {
      if (scopes.some((s) => entries.has(keyOf(s))))
        change(() => {
          for (const s of scopes) entries.delete(keyOf(s));
        });
    },
    /**
     * Drop entries whose cookie is gone. An entry this page can't see is kept until it expires: a
     * cookie on another path being unreadable here doesn't mean it no longer exists.
     *
     * Call {@link reload} *before* reading the jar. Other tabs write the cookie first and its
     * metadata second, so the other order would drop entries for cookies we haven't seen yet.
     */
    prune: (isInJar: (name: string) => boolean, now = Date.now()): boolean => {
      const gone = [...entries.values()].filter((m) => {
        if (m.expiresAt !== null && m.expiresAt + EXPIRY_GRACE_MS <= now) return true;
        if (isInJar(m.name)) return false;
        return m.path === '/' || now - m.updatedAt > MAX_COOKIE_LIFETIME_SECONDS * 1000;
      });
      if (gone.length === 0) return false;
      change(() => {
        for (const m of gone)
          if (entries.get(keyOf(m))?.updatedAt === m.updatedAt) entries.delete(keyOf(m));
      });
      return true;
    },
  };
}
