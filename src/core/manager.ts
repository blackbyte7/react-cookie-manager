import {
  type Backend,
  cookiesWork,
  createDocumentBackend,
  createLocalStorageBackend,
  createMemoryBackend,
  usableLocalStorage,
} from './backends';
import {
  type ConsentOptions,
  decideConsent,
  detectGpc,
  OPTIONAL_CATEGORIES,
  readConsent,
  resolveConsentConfig,
} from './consent';
import {
  categorizeCookie,
  COOKIE_MAX_BYTES,
  type CookieJar,
  createCookieMap,
  DEFAULT_HEADER_BUDGET,
  domainCandidates,
  jarFromValues,
  MAX_COOKIE_LIFETIME_SECONDS,
  normalizeSameSite,
  parseCookieJar,
  validateCookie,
  vendorOf,
} from './cookie';
import {
  cryptoAvailable,
  decryptValue,
  encryptValue,
  isEncryptedValue,
  type KeySource,
  resolveKey,
} from './crypto';
import { createMetaStore, normalizeDomain } from './meta';
import { parseImport, serializeExport } from './transfer';
import type {
  BudgetReport,
  ConsentInput,
  ConsentState,
  ConsentViolation,
  CookieCategory,
  CookieInfo,
  CookieOptions,
  OptionalCategory,
  StorageMechanism,
  ValidationIssue,
  WriteFailureReason,
  WriteResult,
} from './types';

export class CookieManagerError extends Error {
  override readonly name = 'CookieManagerError';
  constructor(
    readonly code:
      | 'decrypt-failed'
      | 'encrypt-failed'
      | 'storage-error'
      | 'key-unavailable'
      | 'key-not-persisted'
      | 'callback-failed',
    message: string,
    readonly cookie?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export interface CookieManagerOptions {
  /** Cookies known up front: a `Cookie` header string or a name→value map. Use it for SSR. In a client component these end up readable in the HTML, so leave out HttpOnly cookies. */
  initialCookies?: string | Record<string, string>;
  /** Storage to use when cookies are disabled. Defaults to `localStorage`, then memory. `false` means memory only. */
  fallback?: 'localStorage' | 'memory' | false;
  /** Default attributes for every write. */
  defaults?: Omit<CookieOptions, 'category'>;
  /** Categorize cookies this app didn't write (runs before the built-in vendor patterns). */
  categorize?: (name: string) => CookieCategory | undefined;
  consent?: ConsentOptions;
  /** Budget for the `Cookie` request header in bytes. Defaults to 8192. */
  headerBudget?: number;
  /** Follow cookie changes from the server, other tabs and other scripts. Defaults to `true`. */
  sync?: boolean;
  /** Turn on {@link CookieManager.setEncrypted}. Pass `{ key }` to bring your own `CryptoKey`. */
  encryption?: boolean | { key?: KeySource };
  /** Log internal decisions with `console.debug`. */
  debug?: boolean;
  onError?: (error: CookieManagerError) => void;
  /** Custom storage backend (mainly for tests). */
  backend?: Backend;
}

export interface ManagerHandlers {
  onError?: ((error: CookieManagerError) => void) | undefined;
  onConsentChange?: ((next: ConsentState, previous: ConsentState) => void) | undefined;
  onViolation?: ((violation: ConsentViolation) => void) | undefined;
}

export interface CookieManagerState {
  /** Plaintext values for every readable cookie (encrypted ones once decrypted). */
  readonly cookies: Readonly<Record<string, string>>;
  readonly list: readonly CookieInfo[];
  readonly consent: ConsentState;
  /** `false` only while encrypted cookies are being decrypted. */
  readonly ready: boolean;
  /**
   * `false` while the visitor's cookies aren't known yet: in server-rendered HTML, and during
   * hydration, unless `initialCookies` was passed. Don't show a consent banner until it's `true`.
   */
  readonly hydrated: boolean;
  readonly revision: number;
}

type DecryptEntry =
  | { payload: string; status: 'pending' }
  | { payload: string; status: 'ok'; plaintext: string }
  | { payload: string; status: 'failed' };

/** Longest delay `setTimeout` supports. */
const MAX_TIMEOUT = 2 ** 31 - 1;
const CHANNEL = 'react-cookie-manager';

const fail = (reason: WriteFailureReason, message: string): WriteResult => ({
  ok: false,
  reason,
  message,
});
const OK: WriteResult = { ok: true };
const UNVERIFIED: WriteResult = { ok: true, verified: false };

const sameJar = (a: CookieJar, b: CookieJar) => {
  const names = Object.keys(a.values);
  return (
    a.headerBytes === b.headerBytes &&
    names.length === Object.keys(b.values).length &&
    names.every(
      (n) => a.values[n] === b.values[n] && a.sizes.get(n)?.copies === b.sizes.get(n)?.copies,
    )
  );
};

/** Merge option objects, ignoring `undefined` so explicit-undefined keys don't erase defaults. */
const mergeDefined = <T extends object>(...sources: (T | undefined)[]): T => {
  const out: Record<string, unknown> = {};
  for (const source of sources) {
    if (!source) continue;
    for (const [k, v] of Object.entries(source)) if (v !== undefined) out[k] = v;
  }
  return out as T;
};

const isBrowser = () => typeof window !== 'undefined' && typeof document !== 'undefined';
const isHttps = () => typeof location !== 'undefined' && location.protocol === 'https:';
const secureContext = () =>
  isHttps() || (typeof globalThis.isSecureContext === 'boolean' && globalThis.isSecureContext);

const isOptional = (category: CookieCategory | undefined): category is OptionalCategory =>
  category !== undefined && category !== 'essential';

export type CookieManager = ReturnType<typeof createCookieManager>;

/**
 * Create a cookie manager. It's framework-agnostic: `<CookieProvider>` wraps one, but you can use it
 * on its own (vanilla JS, other frameworks, tests).
 */
export function createCookieManager(options: CookieManagerOptions = {}) {
  const consentConfig = resolveConsentConfig(options.consent);
  const headerBudget = options.headerBudget ?? DEFAULT_HEADER_BUDGET;
  const encryptionEnabled = options.encryption !== undefined && options.encryption !== false;
  const keySource = typeof options.encryption === 'object' ? options.encryption.key : undefined;
  const initial =
    typeof options.initialCookies === 'object'
      ? jarFromValues(options.initialCookies)
      : parseCookieJar(options.initialCookies);

  const log = (...args: unknown[]) => {
    if (options.debug) console.debug('[cookie-manager]', ...args);
  };
  // Callbacks can be swapped after creation (React passes the latest props through setHandlers).
  let handlers: ManagerHandlers = {
    onError: options.onError,
    onConsentChange: options.consent?.onChange,
    onViolation: options.consent?.onViolation,
  };
  const report = (error: CookieManagerError) => {
    log(error);
    handlers.onError?.(error);
  };
  /** Run an app callback. If it throws, that's reported instead of breaking the write that caused it. */
  const callback = (name: string, run: () => void) => {
    try {
      run();
    } catch (cause) {
      report(new CookieManagerError('callback-failed', `${name} threw`, undefined, { cause }));
    }
  };

  const backend: Backend = (() => {
    if (options.backend) return options.backend;
    if (!isBrowser()) return createMemoryBackend(initial.values);
    if (cookiesWork()) return createDocumentBackend();
    if (options.fallback !== 'memory' && options.fallback !== false) {
      const storage = usableLocalStorage();
      if (storage) return createLocalStorageBackend(storage);
    }
    return createMemoryBackend(initial.values);
  })();
  log('storage:', backend.kind);

  // A memory jar belongs to this manager alone, so it must not share metadata through localStorage.
  const meta = createMetaStore(
    isBrowser() && backend.kind !== 'memory' ? usableLocalStorage() : undefined,
    (cause) => {
      report(
        new CookieManagerError('storage-error', 'Could not persist cookie metadata', undefined, {
          cause,
        }),
      );
    },
  );

  const decrypts = new Map<string, DecryptEntry>();
  let keyPromise: Promise<CryptoKey> | undefined;
  const getKey = () => {
    keyPromise ??= resolveKey(keySource).then(
      ({ key, persistent }) => {
        if (!persistent) {
          report(
            new CookieManagerError(
              'key-not-persisted',
              'IndexedDB is unavailable, so encrypted cookies become unreadable after a reload.',
            ),
          );
        }
        return key;
      },
      (cause: unknown) => {
        keyPromise = undefined; // let the next call try again
        report(
          new CookieManagerError('key-unavailable', 'Could not load the key', undefined, { cause }),
        );
        throw cause;
      },
    );
    return keyPromise;
  };

  const readJar = (): CookieJar => backend.readJar?.() ?? jarFromValues(backend.readAll());
  // Metadata was loaded before this read; see MetaStore.prune for why the order matters.
  let jar = readJar();
  let connections = 0;
  meta.prune((name) => Object.hasOwn(jar.values, name));

  const serverGpc = options.consent?.gpcSignal === true;
  const gpc = isBrowser() ? detectGpc() : serverGpc;
  const consentIn = (source: CookieJar, signal: boolean) =>
    readConsent(source.values[consentConfig.cookieName], consentConfig, signal);
  let consent = consentIn(jar, gpc);
  /** The record `consent` was read from, to notice when another tab or the server replaces it. */
  let consentRecord = jar.values[consentConfig.cookieName];
  /** Our own write or delete also picked up somebody else's change, which still has to be handled. */
  let foreignChanges = false;

  /** Read the jar after changing `name` ourselves. */
  const rereadAfter = (name: string) => {
    const before = jar;
    jar = readJar();
    const names = new Set([...Object.keys(before.values), ...Object.keys(jar.values)]);
    names.delete(name);
    for (const other of names) {
      if (before.values[other] === jar.values[other]) continue;
      foreignChanges = true;
      if (connections > 0) queueMicrotask(refresh);
      return;
    }
  };

  const listeners = new Set<() => void>();
  let revision = 0;
  let batchDepth = 0;
  /** `state` no longer matches the jar and has to be rebuilt before the next read. */
  let stale = false;
  /** Listeners haven't been told about the latest change yet. */
  let dirty = false;
  /** Other tabs haven't been told about the latest change yet. */
  let unannounced = false;

  const inferCategory = (name: string): CookieCategory | undefined =>
    meta.get(name)?.category ?? options.categorize?.(name) ?? categorizeCookie(name);

  const scheduleDecrypt = (name: string, payload: string) => {
    decrypts.set(name, { payload, status: 'pending' });
    const settle = (entry: DecryptEntry) => {
      if (decrypts.get(name)?.payload !== payload) return;
      decrypts.set(name, entry);
      commit();
    };
    void getKey().then(
      (key) =>
        decryptValue(key, name, payload).then(
          (plaintext) => {
            settle({ payload, status: 'ok', plaintext });
          },
          (cause: unknown) => {
            settle({ payload, status: 'failed' });
            report(
              new CookieManagerError('decrypt-failed', `Could not decrypt cookie "${name}"`, name, {
                cause,
              }),
            );
          },
        ),
      () => {
        settle({ payload, status: 'failed' }); // getKey already reported why
      },
    );
  };

  const decryptEntry = (name: string, payload: string): DecryptEntry => {
    const known = decrypts.get(name);
    if (known?.payload === payload) return known;
    if (!cryptoAvailable()) return { payload, status: 'failed' };
    scheduleDecrypt(name, payload);
    return { payload, status: 'pending' };
  };

  /**
   * `live` is the real state. The other kind is the hydration snapshot: it may only contain what
   * the server could have known, so no metadata and no decryption.
   */
  const build = (source: CookieJar, consentState: ConsentState, live: boolean) => {
    const cookies = createCookieMap();
    const list: CookieInfo[] = [];
    let ready = true;
    for (const name of Object.keys(source.values).sort()) {
      const value = source.values[name] ?? '';
      const m = live ? meta.get(name) : undefined;
      const size = source.sizes.get(name);
      const internal = name === consentConfig.cookieName;
      const encrypted = encryptionEnabled && isEncryptedValue(value);
      let plain: string | undefined = value;
      let status: DecryptEntry['status'] = 'ok';
      if (encrypted) {
        const entry: DecryptEntry =
          live && isBrowser() ? decryptEntry(name, value) : { payload: value, status: 'pending' };
        status = entry.status;
        plain = entry.status === 'ok' ? entry.plaintext : undefined;
        if (status === 'pending') ready = false;
      }
      if (plain !== undefined) cookies[name] = plain;
      list.push({
        name,
        value: plain,
        category: internal
          ? 'essential'
          : (m?.category ?? options.categorize?.(name) ?? categorizeCookie(name) ?? 'unclassified'),
        managed: m !== undefined,
        encrypted,
        bytes: size?.bytes ?? 0,
        duplicates: (size?.copies ?? 1) - 1,
        // The consent record carries its own expiry, so that one is always known.
        expiresAt: m ? m.expiresAt : internal ? (consentState.expiresAt ?? undefined) : undefined,
        path: m?.path,
        domain: m?.domain,
        secure: m?.secure,
        sameSite: m?.sameSite,
        partitioned: m?.partitioned,
        updatedAt: m?.updatedAt,
        vendor: vendorOf(name),
        internal,
        pending: status === 'pending',
        error: status === 'failed' ? 'decrypt-failed' : undefined,
      });
    }
    return {
      cookies,
      list,
      consent: consentState,
      ready,
      hydrated: (live && isBrowser()) || options.initialCookies !== undefined,
      revision: revision++,
    } satisfies CookieManagerState;
  };

  const serverState: CookieManagerState = build(initial, consentIn(initial, serverGpc), false);
  let state: CookieManagerState = build(jar, consent, true);

  /** The up-to-date state. Inside a batch this includes writes nobody was notified about yet. */
  const current = (): CookieManagerState => {
    if (stale) {
      stale = false;
      for (const name of decrypts.keys())
        if (!Object.hasOwn(jar.values, name)) decrypts.delete(name);
      state = build(jar, consent, true);
    }
    return state;
  };

  let channel: BroadcastChannel | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;

  /** Nothing tells us when a cookie runs out, so look again when the next one is due. */
  const watchExpiry = () => {
    clearTimeout(expiryTimer);
    if (connections === 0 || options.sync === false || !isBrowser()) return;
    const next = Math.min(...current().list.map((c) => c.expiresAt ?? Infinity));
    if (next === Infinity) return;
    // Max-Age is in full seconds, so the cookie can last up to a second longer than planned.
    const delay = Math.max(next - Date.now(), 0) + 1000;
    expiryTimer = setTimeout(
      () => {
        refresh();
        watchExpiry();
      },
      Math.min(delay, MAX_TIMEOUT),
    );
  };

  function commit() {
    stale = true;
    dirty = true;
    if (batchDepth > 0) return;
    dirty = false;
    current();
    if (unannounced) {
      unannounced = false;
      channel?.postMessage({ type: 'changed' });
    }
    watchExpiry();
    for (const l of [...listeners]) l();
  }

  /** Like {@link commit}, for changes made here that other tabs should pick up. */
  const commitAndAnnounce = () => {
    unannounced = true;
    commit();
  };

  // ---------------------------------------------------------------------------------------------
  // reads

  const get = (name: string): string | undefined => current().cookies[name];
  const has = (name: string): boolean => Object.hasOwn(jar.values, name);
  const getInfo = (name: string): CookieInfo | undefined =>
    current().list.find((c) => c.name === name);

  const validationContext = () => ({
    // Secure / HTTPS rules only apply to real cookies.
    secureContext: backend.kind === 'cookies' ? secureContext() : true,
    // Must match the default used by write() below.
    defaultSecure: backend.kind === 'cookies' && isHttps(),
    hostname:
      backend.kind === 'cookies' && typeof location !== 'undefined' ? location.hostname : undefined,
    pathname:
      backend.kind === 'cookies' && typeof location !== 'undefined' ? location.pathname : undefined,
    fromScript: true,
  });

  /** Per-call options over the defaults. A per-call `expires` also beats a default `maxAge`. */
  const withDefaults = <T extends CookieOptions>(opts: T): T => {
    const merged = mergeDefined<T>(options.defaults as T | undefined, opts);
    if (opts.expires !== undefined && opts.maxAge === undefined) delete merged.maxAge;
    return merged;
  };

  const validate = (
    name: string,
    value: unknown,
    opts: CookieOptions & { httpOnly?: boolean } = {},
  ): ValidationIssue[] => {
    const issues = validateCookie(name, value, withDefaults(opts), validationContext());
    const looksLike = opts.category === 'essential' ? categorizeCookie(name) : undefined;
    if (isOptional(looksLike)) {
      const vendor = vendorOf(name);
      issues.push({
        severity: 'warning',
        field: 'category',
        message: `This looks like ${vendor ? `a ${vendor}` : `an "${looksLike}"`} cookie, but it's marked essential, so it's written without consent.`,
      });
    }
    return issues;
  };

  const allowed = (category: CookieCategory) =>
    category === 'essential' || consent.categories[category];

  // ---------------------------------------------------------------------------------------------
  // writes

  /**
   * Counts writes and deletes per name. Encryption is async, so it uses this to notice that
   * something newer happened to the cookie in the meantime.
   */
  const operations = new Map<string, number>();
  const nextOperation = (name: string): number => {
    const id = (operations.get(name) ?? 0) + 1;
    operations.set(name, id);
    return id;
  };

  const reserved = (name: string): WriteResult | undefined =>
    name === consentConfig.cookieName
      ? fail('invalid-name', 'This name is reserved for the consent record.')
      : undefined;

  const refusal = (category: CookieCategory): WriteResult | undefined => {
    if (allowed(category)) return undefined;
    return fail(
      'no-consent',
      (consent.locked as readonly string[]).includes(category)
        ? `"${category}" cookies are blocked by the browser's Global Privacy Control signal.`
        : `No consent for "${category}" cookies.`,
    );
  };

  const write = (
    name: string,
    value: string,
    opts: CookieOptions & { httpOnly?: boolean },
    encrypted = false,
  ): WriteResult => {
    const category = opts.category ?? inferCategory(name) ?? 'essential';
    const refused = refusal(category);
    if (refused) return refused;
    const firstError = validate(name, value, opts).find((i) => i.severity === 'error');
    if (firstError) return fail(firstError.reason ?? 'invalid-attribute', firstError.message);

    const merged = withDefaults(opts);
    const attrs = {
      maxAge: merged.maxAge,
      expires: merged.maxAge === undefined ? merged.expires : undefined,
      path: merged.path ?? '/',
      domain: normalizeDomain(merged.domain),
      sameSite: normalizeSameSite(merged.sameSite) ?? 'Lax',
      secure: merged.secure ?? (backend.kind === 'cookies' && isHttps()),
      partitioned: merged.partitioned ?? false,
    };
    const now = Date.now();
    const requested =
      attrs.maxAge !== undefined
        ? now + attrs.maxAge * 1000
        : attrs.expires !== undefined
          ? new Date(attrs.expires).getTime()
          : null;
    const expiresAt =
      requested === null ? null : Math.min(requested, now + MAX_COOKIE_LIFETIME_SECONDS * 1000);
    const expired = expiresAt !== null && expiresAt <= now;

    nextOperation(name);
    let stored: ReturnType<Backend['write']>;
    try {
      stored = backend.write(name, value, attrs);
    } catch (cause) {
      report(new CookieManagerError('storage-error', `Failed to write "${name}"`, name, { cause }));
      return fail('storage-error', `Storage threw while writing "${name}".`);
    }
    if (stored === false && !expired) {
      return fail(
        'rejected-by-browser',
        `The browser didn't store "${name}". Check third-party cookie blocking, the domain and the Secure flag.`,
      );
    }

    // Read the jar again instead of assuming: another copy with a longer path can hide this one.
    rereadAfter(name);
    if (expired) {
      meta.delete([{ name, path: attrs.path, domain: attrs.domain }]);
    } else {
      meta.set({
        name,
        category,
        path: attrs.path,
        domain: attrs.domain,
        secure: attrs.secure,
        sameSite: attrs.sameSite,
        partitioned: attrs.partitioned,
        expiresAt,
        encrypted,
        updatedAt: now,
        readable: stored === true,
      });
    }
    log('set', name, attrs, stored);
    commitAndAnnounce();
    return stored === 'unreadable' && !expired ? UNVERIFIED : OK;
  };

  /**
   * Write a cookie. Without a `category` it's inferred (last write, `categorize`, known vendors,
   * name prefix) and falls back to `essential`.
   */
  const set = (name: string, value: string, opts: CookieOptions = {}): WriteResult =>
    reserved(name) ?? write(name, value, opts);

  /** Delete a cookie whose attributes are unknown, by trying every path and domain it could have. */
  const removeEverywhere = (name: string) => {
    // Both URLs matter: browsers differ in which one they match cookies against after pushState.
    const loaded = performance.getEntriesByType('navigation')[0]?.name;
    const paths = new Set(['/']);
    for (const pathname of [location.pathname, loaded ? new URL(loaded).pathname : '/']) {
      const segments = pathname.split('/').filter(Boolean);
      segments.forEach((_, i) => {
        const path = `/${segments.slice(0, i + 1).join('/')}`;
        paths.add(path).add(`${path}/`);
      });
    }
    for (const partitioned of secureContext() ? [false, true] : [false]) {
      for (const path of paths)
        for (const domain of [undefined, ...domainCandidates(location.hostname)])
          backend.remove(name, { path, domain, partitioned });
      if (!Object.hasOwn(backend.readAll(), name)) return;
    }
  };

  /**
   * Delete a cookie. By default every copy this page can reach goes. With `path` or `domain`, only
   * that exact one does.
   */
  const remove = (name: string, opts: { path?: string; domain?: string } = {}): WriteResult => {
    nextOperation(name);
    const copiesBefore = jar.sizes.get(name)?.copies ?? 0;
    const domain = normalizeDomain(opts.domain);
    const exact = opts.path !== undefined || domain !== undefined;
    const known = meta
      .all(name)
      .filter(
        (m) =>
          (opts.path === undefined || m.path === opts.path) &&
          (domain === undefined || m.domain === domain),
      );
    if (!exact && known.length === 0 && copiesBefore === 0) return OK;

    const targets =
      exact && known.length === 0
        ? [{ name, path: opts.path ?? '/', domain, readable: false }]
        : known;
    for (const target of targets) backend.remove(name, target);
    if (
      !exact &&
      backend.kind === 'cookies' &&
      isBrowser() &&
      Object.hasOwn(backend.readAll(), name)
    )
      removeEverywhere(name);

    rereadAfter(name);
    const copies = jar.sizes.get(name)?.copies ?? 0;
    const unconfirmed = targets.some((t) => !t.readable);
    if (exact ? copies >= copiesBefore && copies > 0 && !unconfirmed : copies > 0) {
      commit();
      return fail(
        'rejected-by-browser',
        `"${name}" is still present. It was probably set with a path or domain this page can't reach.`,
      );
    }
    meta.delete(targets);
    commitAndAnnounce();
    return unconfirmed ? UNVERIFIED : OK;
  };

  /** Attributes this app used last time for `name`, overridden by `opts`. Keeps expiry as an absolute date. */
  const remembered = (name: string, opts: CookieOptions): CookieOptions => {
    const m = meta.get(name);
    if (!m) return opts;
    const keepExpiry =
      opts.maxAge === undefined && opts.expires === undefined && m.expiresAt !== null
        ? { expires: m.expiresAt }
        : {};
    return mergeDefined<CookieOptions>(
      {
        category: m.category,
        path: m.path,
        domain: m.domain,
        secure: m.secure,
        sameSite: m.sameSite,
        partitioned: m.partitioned,
      },
      keepExpiry,
      opts,
    );
  };

  /** Change a value but keep the cookie's category, path, domain, flags and expiry. */
  const update = (name: string, value: string, opts: CookieOptions = {}): WriteResult => {
    if (meta.get(name)?.encrypted) {
      return fail('invalid-value', `"${name}" is encrypted. Use setEncrypted() to change it.`);
    }
    return set(name, value, remembered(name, opts));
  };

  /** Group changes into one notification. Reads inside see the writes made so far. */
  const batch = <T>(fn: () => T): T => {
    batchDepth++;
    try {
      return fn();
    } finally {
      batchDepth--;
      if (batchDepth === 0 && dirty) commit();
    }
  };

  const setMany = (
    values: Record<string, string>,
    opts?: CookieOptions,
  ): Record<string, WriteResult> =>
    batch(() => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, set(k, v, opts)])));

  const removeMany = (names: readonly string[]): Record<string, WriteResult> =>
    batch(() => Object.fromEntries(names.map((n) => [n, remove(n)])));

  /** Remove every cookie this page can reach except the consent record. */
  const clear = (): Record<string, WriteResult> =>
    removeMany(
      [...new Set([...Object.keys(jar.values), ...meta.names()])].filter(
        (name) => name !== consentConfig.cookieName,
      ),
    );

  /**
   * Write an AES-GCM encrypted cookie, keeping the attributes it had. If the same cookie is written
   * or removed again before encryption finishes, the newer call wins and this one returns `superseded`.
   */
  const setEncrypted = async (
    name: string,
    value: string,
    opts: CookieOptions = {},
  ): Promise<WriteResult> => {
    const denied = reserved(name);
    if (denied) return denied;
    opts = remembered(name, opts);
    if (!encryptionEnabled)
      return fail(
        'encryption-unavailable',
        'Pass `encryption` to the provider to use encrypted cookies.',
      );
    if (!cryptoAvailable())
      return fail(
        'encryption-unavailable',
        'Web Crypto is unavailable (an HTTPS page is required).',
      );
    const refused = refusal(opts.category ?? inferCategory(name) ?? 'essential');
    if (refused) return refused;
    const invalid = validate(name, value, opts).find(
      (i) => i.severity === 'error' && i.reason !== 'too-large',
    );
    if (invalid) return fail(invalid.reason ?? 'invalid-attribute', invalid.message);

    const operation = nextOperation(name);
    let key: CryptoKey;
    try {
      key = await getKey();
    } catch {
      return fail('encryption-unavailable', 'The encryption key could not be loaded.');
    }
    let payload: string;
    try {
      payload = await encryptValue(key, name, value);
    } catch (cause) {
      report(
        new CookieManagerError('encrypt-failed', `Could not encrypt "${name}"`, name, { cause }),
      );
      return fail('encryption-unavailable', 'Encryption failed.');
    }
    if (operations.get(name) !== operation)
      return fail('superseded', `"${name}" was written or removed again in the meantime.`);

    const previous = decrypts.get(name);
    decrypts.set(name, { payload, status: 'ok', plaintext: value });
    const result = write(name, payload, opts, true);
    if (!result.ok) {
      if (previous) decrypts.set(name, previous);
      else decrypts.delete(name);
    }
    return result;
  };

  // ---------------------------------------------------------------------------------------------
  // consent

  /** Delete everything whose category isn't allowed, including cookies on paths this page can't read. */
  const purgeDisallowed = (): Record<string, WriteResult> => {
    if (!consentConfig.purgeOnRevoke) return {};
    const names = [...new Set([...Object.keys(jar.values), ...meta.names()])].filter((name) => {
      if (name === consentConfig.cookieName) return false;
      const category = inferCategory(name);
      return category !== undefined && !allowed(category);
    });
    if (names.length) log('purge', names);
    return removeMany(names);
  };

  const reportedViolations = new Set<string>();

  /**
   * Hold other scripts to the decision too. Cookies that appear without consent are reported, and
   * deleted once the visitor has decided.
   */
  const enforce = () => {
    const violations: Omit<ConsentViolation, 'removed'>[] = [];
    for (const name of Object.keys(jar.values)) {
      if (name === consentConfig.cookieName || meta.get(name) || reportedViolations.has(name))
        continue;
      const category = inferCategory(name);
      if (isOptional(category) && !allowed(category))
        violations.push({ name, category, vendor: vendorOf(name) });
    }
    const removed = consent.status === 'decided' ? purgeDisallowed() : {};
    for (const violation of violations) {
      reportedViolations.add(violation.name);
      callback('consent.onViolation', () =>
        handlers.onViolation?.({ ...violation, removed: removed[violation.name]?.ok === true }),
      );
    }
  };

  const applyConsent = (next: ConsentState) => {
    const previous = consent;
    consent = next;
    consentRecord = jar.values[consentConfig.cookieName];
    batch(() => {
      purgeDisallowed();
      commit();
    });
    callback('consent.onChange', () => handlers.onConsentChange?.(next, previous));
  };

  /**
   * Record a decision. Categories you leave out keep their value. The decision applies right away;
   * the result tells you whether the record itself could be stored for the next visit.
   */
  const setConsent = (input: ConsentInput, source = 'api'): WriteResult => {
    const { state: next, serialized } = decideConsent(
      consent,
      input,
      // `onClick={acceptAll}` passes a click event here.
      typeof source === 'string' ? source : 'api',
      consentConfig,
    );
    const result = batch(() => {
      const stored = write(consentConfig.cookieName, serialized, {
        maxAge: Math.round(consentConfig.maxAgeMs / 1000),
        path: '/',
        sameSite: 'Lax',
        category: 'essential',
      });
      applyConsent(next);
      return stored;
    });
    if (!result.ok) {
      report(
        new CookieManagerError(
          'storage-error',
          `The consent record could not be stored: ${result.message}`,
          consentConfig.cookieName,
        ),
      );
    }
    return result;
  };

  const all = (on: boolean): ConsentInput =>
    Object.fromEntries(OPTIONAL_CATEGORIES.map((c) => [c, on]));
  const acceptAll = (source = 'banner'): WriteResult =>
    setConsent(all(true), typeof source === 'string' ? source : 'banner');
  const rejectAll = (source = 'banner'): WriteResult =>
    setConsent(all(false), typeof source === 'string' ? source : 'banner');
  /** Forget the decision, so `status` returns to `pending` and the banner shows again. */
  const resetConsent = (): void => {
    batch(() => {
      remove(consentConfig.cookieName);
      applyConsent(readConsent(undefined, consentConfig, gpc));
    });
  };
  const hasConsent = (category: CookieCategory) => allowed(category);

  // ---------------------------------------------------------------------------------------------
  // sync

  /** Re-read the jar. Called automatically on external changes; call it yourself after a `fetch` that sets cookies. */
  function refresh(): void {
    // Metadata first, then the jar; see MetaStore.prune.
    const metaChanged = meta.reload();
    const next = readJar();
    const pruned = meta.prune((name) => Object.hasOwn(next.values, name));
    if (!foreignChanges && !metaChanged && !pruned && sameJar(next, jar)) return;
    foreignChanges = false;
    jar = next;
    if (jar.values[consentConfig.cookieName] !== consentRecord) {
      applyConsent(consentIn(jar, gpc));
    } else {
      batch(() => {
        commit();
        enforce();
      });
    }
  }

  let teardown: (() => void) | undefined;

  /** Start listening for external changes. Returns a disconnect function. Safe to call more than once (ref-counted). */
  const connect = (): (() => void) => {
    connections++;
    if (connections === 1 && isBrowser() && options.sync !== false) {
      const cleanups: (() => void)[] = [];
      let queued = false;
      const queueRefresh = () => {
        if (queued) return;
        queued = true;
        queueMicrotask(() => {
          queued = false;
          refresh();
        });
      };
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(CHANNEL);
        channel.onmessage = queueRefresh;
        cleanups.push(() => {
          channel?.close();
          channel = undefined;
        });
      }
      const store = (globalThis as { cookieStore?: EventTarget }).cookieStore;
      if (store && backend.kind === 'cookies') {
        store.addEventListener('change', queueRefresh);
        cleanups.push(() => {
          store.removeEventListener('change', queueRefresh);
        });
      }
      const onVisible = () => {
        if (document.visibilityState === 'visible') queueRefresh();
      };
      window.addEventListener('focus', queueRefresh);
      window.addEventListener('pageshow', queueRefresh); // back/forward cache
      document.addEventListener('visibilitychange', onVisible);
      if (backend.kind === 'localStorage') window.addEventListener('storage', queueRefresh);
      cleanups.push(() => {
        window.removeEventListener('focus', queueRefresh);
        window.removeEventListener('pageshow', queueRefresh);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('storage', queueRefresh);
      });
      teardown = () => {
        for (const c of cleanups) c();
      };
      refresh();
      enforce();
      watchExpiry();
    }
    let disconnected = false;
    return () => {
      if (disconnected) return;
      disconnected = true;
      connections--;
      if (connections === 0) {
        teardown?.();
        teardown = undefined;
        clearTimeout(expiryTimer);
      }
    };
  };

  /** Resolves once every encrypted cookie has been decrypted (or failed). */
  const whenReady = (): Promise<void> =>
    current().ready
      ? Promise.resolve()
      : new Promise((resolve) => {
          const unsubscribe = subscribe(() => {
            if (current().ready) {
              unsubscribe();
              resolve();
            }
          });
        });

  // ---------------------------------------------------------------------------------------------
  // utilities

  const getBudget = (): BudgetReport => {
    const { list } = current();
    const sizes = list.map((c) => ({ name: c.name, bytes: c.bytes }));
    const { headerBytes } = jar;
    const percent = (headerBytes / headerBudget) * 100;
    return {
      headerBytes,
      limit: headerBudget,
      percent,
      level: percent >= 100 ? 'critical' : percent >= 75 ? 'warn' : 'ok',
      cookieCount: sizes.length,
      perCookieLimit: COOKIE_MAX_BYTES,
      largest: [...sizes].sort((a, b) => b.bytes - a.bytes).slice(0, 5),
      nearLimit: sizes.filter((c) => c.bytes >= COOKIE_MAX_BYTES * 0.9).map((c) => c.name),
      duplicated: list.filter((c) => c.duplicates > 0).map((c) => c.name),
    };
  };

  /** JSON snapshot of plain (non-encrypted, non-internal) cookies, with categories and attributes. */
  const exportCookies = (): string => serializeExport(current().list);

  /**
   * Import a snapshot from {@link exportCookies}, or a flat `{ name: value }` object (v1 format).
   * Consent still applies. An unreadable file gives a single failure under the key `''`.
   */
  const importCookies = (json: string): Record<string, WriteResult> => {
    const entries = parseImport(json);
    if (typeof entries === 'string') return { '': fail('invalid-value', entries) };
    const now = Date.now();
    return batch(() =>
      Object.fromEntries(
        entries.map(({ name, value, options: opts }) => [
          name,
          // Already expired in the file: nothing to restore.
          typeof opts.expires === 'number' && opts.expires <= now ? OK : set(name, value, opts),
        ]),
      ),
    );
  };

  /**
   * Create a random token for the double-submit-cookie CSRF pattern. This is only half of it: your
   * server must compare the cookie with a header or form field (ideally HMAC-signed). Returns
   * `undefined` if the cookie couldn't be written.
   */
  const generateCsrfToken = (
    name = isHttps() ? '__Host-csrf' : 'csrf_token',
  ): string | undefined => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const result = set(name, token, { sameSite: 'Strict', path: '/', category: 'essential' });
    return result.ok ? token : undefined;
  };

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    // state
    subscribe,
    getState: current,
    /** What the server rendered with. React uses it on the server and while hydrating. */
    getServerState: (): CookieManagerState => (isBrowser() ? serverState : current()),
    get storage(): StorageMechanism {
      return backend.kind;
    },
    encryptionEnabled,
    headerBudget,
    // reads
    get,
    has,
    getAll: () => current().cookies,
    getInfo,
    list: () => current().list,
    validate,
    getBudget,
    // writes
    set,
    update,
    remove,
    setMany,
    removeMany,
    clear,
    batch,
    setEncrypted,
    // consent
    getConsent: () => consent,
    setConsent,
    acceptAll,
    rejectAll,
    resetConsent,
    hasConsent,
    // misc
    exportCookies,
    importCookies,
    generateCsrfToken,
    refresh,
    connect,
    whenReady,
    /** Replace the error/consent callbacks without recreating the manager. */
    setHandlers: (next: ManagerHandlers) => {
      handlers = next;
    },
  };
}
