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
  byteLength,
  categorizeCookie,
  COOKIE_MAX_BYTES,
  DEFAULT_HEADER_BUDGET,
  domainCandidates,
  encodeValue,
  KNOWN_COOKIE_PATTERNS,
  normalizeSameSite,
  parseCookieHeader,
  pathMatches,
  validateCookie,
} from './cookie';
import {
  cryptoAvailable,
  decryptValue,
  encryptValue,
  isEncryptedValue,
  type KeySource,
  resolveKey,
} from './crypto';
import type {
  BudgetReport,
  ConsentInput,
  ConsentState,
  CookieCategory,
  CookieInfo,
  CookieOptions,
  SameSite,
  StorageMechanism,
  ValidationIssue,
  WriteFailureReason,
  WriteResult,
} from './types';

export class CookieManagerError extends Error {
  override readonly name = 'CookieManagerError';
  constructor(
    readonly code:
      'decrypt-failed' | 'encrypt-failed' | 'storage-error' | 'key-unavailable' | 'callback-failed',
    message: string,
    readonly cookie?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export interface CookieManagerOptions {
  /** Cookies known up front: a `Cookie` header string or a name→value map. Use it for SSR. */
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
}

export interface CookieManagerState {
  /** Plaintext values for every readable cookie (encrypted ones once decrypted). */
  readonly cookies: Readonly<Record<string, string>>;
  readonly list: readonly CookieInfo[];
  readonly consent: ConsentState;
  /** `false` only while encrypted cookies are being decrypted. */
  readonly ready: boolean;
  readonly revision: number;
}

interface Meta {
  category: CookieCategory;
  path: string;
  domain?: string | undefined;
  secure: boolean;
  sameSite: SameSite;
  partitioned: boolean;
  expiresAt: number | null;
  encrypted: boolean;
  updatedAt: number;
}

type DecryptEntry =
  | { payload: string; status: 'pending' }
  | { payload: string; status: 'ok'; plaintext: string }
  | { payload: string; status: 'failed' };

const META_KEY = 'rcm:meta';
const CHANNEL = 'react-cookie-manager';

const fail = (reason: WriteFailureReason, message: string): WriteResult => ({
  ok: false,
  reason,
  message,
});
const OK: WriteResult = { ok: true };

const shallowEqual = (a: Record<string, string>, b: Record<string, string>) => {
  const ak = Object.keys(a);
  if (ak.length !== Object.keys(b).length) return false;
  return ak.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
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
    typeof options.initialCookies === 'string'
      ? parseCookieHeader(options.initialCookies)
      : { ...options.initialCookies };

  const log = (...args: unknown[]) => {
    if (options.debug) console.debug('[cookie-manager]', ...args);
  };
  // Callbacks can be swapped after creation (React passes the latest props through setHandlers).
  let handlers: ManagerHandlers = {
    onError: options.onError,
    onConsentChange: consentConfig.onChange,
  };
  const report = (error: CookieManagerError) => {
    log(error);
    handlers.onError?.(error);
  };

  const backend: Backend = (() => {
    if (options.backend) return options.backend;
    if (!isBrowser()) return createMemoryBackend(initial);
    if (cookiesWork()) return createDocumentBackend();
    if (options.fallback !== 'memory' && options.fallback !== false) {
      const storage = usableLocalStorage();
      if (storage) return createLocalStorageBackend(storage);
    }
    return createMemoryBackend(initial);
  })();
  log('storage:', backend.kind);

  // Metadata for cookies this app wrote: attributes aren't readable from document.cookie, so we remember them.
  const metaStorage = isBrowser() ? usableLocalStorage() : undefined;
  const meta = new Map<string, Meta>();
  try {
    const stored = metaStorage?.getItem(META_KEY);
    if (stored)
      for (const [k, v] of Object.entries(JSON.parse(stored) as Record<string, Meta>))
        meta.set(k, v);
  } catch {
    // corrupt metadata only loses attribute memory, never cookies
  }
  const persistMeta = () => {
    try {
      metaStorage?.setItem(META_KEY, JSON.stringify(Object.fromEntries(meta)));
    } catch (cause) {
      report(
        new CookieManagerError('storage-error', 'Could not persist cookie metadata', undefined, {
          cause,
        }),
      );
    }
  };

  const decrypts = new Map<string, DecryptEntry>();
  let keyPromise: Promise<CryptoKey> | undefined;
  const getKey = () => {
    keyPromise ??= resolveKey(keySource).then(({ key, persistent }) => {
      if (!persistent) log('IndexedDB unavailable: encrypted cookies will not survive a reload');
      return key;
    });
    return keyPromise;
  };

  let raw: Record<string, string> = backend.readAll();

  const gpc = detectGpc();
  let consent = readConsent(raw[consentConfig.cookieName], consentConfig, gpc);

  const listeners = new Set<() => void>();
  let state: CookieManagerState;
  let revision = 0;
  let batchDepth = 0;
  let dirty = false;

  const categoryOf = (name: string): CookieCategory | 'unclassified' => {
    if (name === consentConfig.cookieName) return 'essential';
    return (
      meta.get(name)?.category ??
      options.categorize?.(name) ??
      categorizeCookie(name) ??
      'unclassified'
    );
  };

  const scheduleDecrypt = (name: string, payload: string) => {
    decrypts.set(name, { payload, status: 'pending' });
    void getKey()
      .then((key) => decryptValue(key, name, payload))
      .then(
        (plaintext) => {
          if (decrypts.get(name)?.payload !== payload) return;
          decrypts.set(name, { payload, status: 'ok', plaintext });
        },
        (cause: unknown) => {
          if (decrypts.get(name)?.payload !== payload) return;
          decrypts.set(name, { payload, status: 'failed' });
          report(
            new CookieManagerError('decrypt-failed', `Could not decrypt cookie "${name}"`, name, {
              cause,
            }),
          );
        },
      )
      .finally(() => {
        commit();
      });
  };

  const build = (): CookieManagerState => {
    const cookies: Record<string, string> = {};
    const list: CookieInfo[] = [];
    let pending = 0;
    for (const name of Object.keys(raw).sort()) {
      const value = raw[name] ?? '';
      const m = meta.get(name);
      let plain: string | undefined = value;
      let encrypted = false;
      let error: CookieInfo['error'];
      let isPending = false;
      if (isEncryptedValue(value) && encryptionEnabled) {
        encrypted = true;
        let entry = decrypts.get(name);
        if (entry?.payload !== value) {
          if (!isBrowser()) entry = { payload: value, status: 'pending' };
          else if (cryptoAvailable()) {
            scheduleDecrypt(name, value);
            entry = decrypts.get(name);
          }
          entry ??= { payload: value, status: 'failed' };
        }
        plain = entry.status === 'ok' ? entry.plaintext : undefined;
        if (entry.status === 'pending') {
          pending++;
          isPending = true;
        }
        if (entry.status === 'failed') error = 'decrypt-failed';
      }
      if (plain !== undefined) cookies[name] = plain;
      const vendor = KNOWN_COOKIE_PATTERNS.find((p) => p.pattern.test(name))?.vendor;
      list.push({
        name,
        value: plain,
        category: categoryOf(name),
        managed: m !== undefined,
        encrypted,
        bytes: byteLength(name) + 1 + byteLength(encodeValue(value)),
        expiresAt: m ? m.expiresAt : undefined,
        path: m?.path,
        domain: m?.domain,
        secure: m?.secure,
        sameSite: m?.sameSite,
        partitioned: m?.partitioned,
        updatedAt: m?.updatedAt,
        vendor,
        internal: name === consentConfig.cookieName,
        pending: isPending,
        error,
      });
    }
    for (const name of decrypts.keys()) if (!Object.hasOwn(raw, name)) decrypts.delete(name);
    return {
      cookies,
      list,
      consent,
      ready: pending === 0,
      revision: revision++,
    };
  };

  // Hydration snapshot: what the server rendered with (`initialCookies`), or the first client read.
  let serverState: CookieManagerState;
  if (options.initialCookies !== undefined && isBrowser() && backend.kind !== 'memory') {
    const clientRaw = raw;
    const clientConsent = consent;
    raw = initial;
    consent = readConsent(raw[consentConfig.cookieName], consentConfig, gpc);
    serverState = build();
    raw = clientRaw;
    consent = clientConsent;
    state = build();
  } else {
    state = build();
    serverState = state;
  }

  const notify = () => {
    for (const l of [...listeners]) l();
  };
  function commit() {
    if (batchDepth > 0) {
      dirty = true;
      return;
    }
    dirty = false;
    state = build();
    notify();
  }

  let channel: BroadcastChannel | undefined;
  const broadcast = () => {
    try {
      channel?.postMessage({ type: 'changed' });
    } catch {
      // closed channel
    }
  };

  // ---------------------------------------------------------------------------------------------
  // reads

  const get = (name: string): string | undefined => state.cookies[name];
  const has = (name: string): boolean => Object.hasOwn(raw, name);
  const getInfo = (name: string): CookieInfo | undefined => state.list.find((c) => c.name === name);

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

  const validate = (
    name: string,
    value: unknown,
    opts: CookieOptions & { httpOnly?: boolean } = {},
  ): ValidationIssue[] =>
    validateCookie(
      name,
      value,
      mergeDefined<CookieOptions & { httpOnly?: boolean }>(options.defaults, opts),
      validationContext(),
    );

  const allowed = (category: CookieCategory) =>
    category === 'essential' || consent.categories[category];

  // ---------------------------------------------------------------------------------------------
  // writes

  const write = (
    name: string,
    value: string,
    opts: CookieOptions & { httpOnly?: boolean },
    flags: { encrypted: boolean; bypassConsent?: boolean },
  ): WriteResult => {
    const prev = meta.get(name);
    const category = opts.category ?? prev?.category ?? 'essential';
    if (!flags.bypassConsent && !allowed(category)) {
      return fail(
        'no-consent',
        (consent.locked as readonly string[]).includes(category)
          ? `"${category}" cookies are blocked by the browser's Global Privacy Control signal.`
          : `No consent for "${category}" cookies.`,
      );
    }
    const issues = validate(name, value, opts);
    const firstError = issues.find((i) => i.severity === 'error');
    if (firstError) return fail(firstError.reason ?? 'invalid-attribute', firstError.message);

    const merged = mergeDefined<CookieOptions>(options.defaults, opts);
    const sameSite = normalizeSameSite(merged.sameSite) ?? 'Lax';
    const secure = merged.secure ?? (backend.kind === 'cookies' && isHttps());
    const attrs = {
      maxAge: merged.maxAge,
      expires: merged.maxAge === undefined ? merged.expires : undefined,
      path: merged.path ?? '/',
      domain: merged.domain,
      sameSite,
      secure,
      partitioned: merged.partitioned ?? false,
    };
    const expiresAt =
      attrs.maxAge !== undefined
        ? Date.now() + attrs.maxAge * 1000
        : attrs.expires !== undefined
          ? new Date(attrs.expires).getTime()
          : null;

    let stuck: boolean;
    try {
      stuck = backend.write(name, value, attrs);
    } catch (cause) {
      report(new CookieManagerError('storage-error', `Failed to write "${name}"`, name, { cause }));
      return fail('storage-error', `Storage threw while writing "${name}".`);
    }
    const expired = expiresAt !== null && expiresAt <= Date.now();
    if (!stuck && !expired) {
      return fail(
        'rejected-by-browser',
        `The browser didn't store "${name}". Check third-party cookie blocking, the domain and the Secure flag.`,
      );
    }

    const visibleHere =
      backend.kind !== 'cookies' ||
      typeof location === 'undefined' ||
      pathMatches(attrs.path, location.pathname);
    if (expired) {
      const { [name]: _removed, ...rest } = raw;
      raw = rest;
      meta.delete(name);
    } else if (!visibleHere) {
      log('set', name, 'on another path; not readable from this page');
      return OK;
    } else {
      raw = { ...raw, [name]: value };
      meta.set(name, {
        category,
        path: attrs.path,
        domain: attrs.domain,
        secure: attrs.secure,
        sameSite,
        partitioned: attrs.partitioned,
        expiresAt,
        encrypted: flags.encrypted,
        updatedAt: Date.now(),
      });
    }
    persistMeta();
    log('set', name, attrs);
    commit();
    broadcast();
    return OK;
  };

  const set = (name: string, value: string, opts: CookieOptions = {}): WriteResult => {
    if (name === consentConfig.cookieName)
      return fail('invalid-name', 'This name is reserved for the consent record.');
    return write(name, value, opts, { encrypted: false });
  };

  const removeRaw = (name: string, opts?: { path?: string; domain?: string }) => {
    const m = meta.get(name);
    backend.remove(name, { path: opts?.path ?? m?.path, domain: opts?.domain ?? m?.domain });
    if (
      backend.kind === 'cookies' &&
      typeof location !== 'undefined' &&
      backend.readAll()[name] !== undefined
    ) {
      // Unknown attributes (a cookie set by a script or the server): try every path/domain it could have.
      const paths = ['/'];
      const segments = location.pathname.split('/').filter(Boolean);
      for (let i = 1; i <= segments.length; i++) paths.push('/' + segments.slice(0, i).join('/'));
      const domains = [
        undefined,
        ...domainCandidates(location.hostname),
        ...domainCandidates(location.hostname).map((d) => '.' + d),
      ];
      for (const path of paths)
        for (const domain of domains) backend.remove(name, { path, domain });
    }
  };

  const remove = (name: string, opts?: { path?: string; domain?: string }): WriteResult => {
    if (!has(name)) return OK;
    removeRaw(name, opts);
    const stillThere = backend.readAll()[name] !== undefined;
    raw = backend.readAll();
    meta.delete(name);
    persistMeta();
    commit();
    broadcast();
    return stillThere
      ? fail(
          'rejected-by-browser',
          `"${name}" is still present. It was probably set with a path or domain this page can't reach.`,
        )
      : OK;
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

  /** Remove every readable cookie except the consent record. */
  const clear = (): void => {
    batch(() => {
      for (const name of Object.keys(raw)) if (name !== consentConfig.cookieName) remove(name);
    });
  };

  const setEncrypted = async (
    name: string,
    value: string,
    opts: CookieOptions = {},
  ): Promise<WriteResult> => {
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
    const category = opts.category ?? meta.get(name)?.category ?? 'essential';
    if (!allowed(category)) return fail('no-consent', `No consent for "${category}" cookies.`);
    const pre = validate(name, value, opts).find(
      (i) => i.severity === 'error' && i.reason !== 'too-large',
    );
    if (pre) return fail(pre.reason ?? 'invalid-attribute', pre.message);
    let payload: string;
    try {
      payload = await encryptValue(await getKey(), name, value);
    } catch (cause) {
      report(
        new CookieManagerError('encrypt-failed', `Could not encrypt "${name}"`, name, { cause }),
      );
      return fail('encryption-unavailable', 'Encryption failed.');
    }
    decrypts.set(name, { payload, status: 'ok', plaintext: value });
    return write(name, payload, opts, { encrypted: true });
  };

  // ---------------------------------------------------------------------------------------------
  // consent

  const purgeDisallowed = () => {
    if (!consentConfig.purgeOnRevoke) return;
    batch(() => {
      for (const name of Object.keys(raw)) {
        const category = categoryOf(name);
        if (category !== 'unclassified' && !allowed(category)) {
          log('purge', name, category);
          remove(name);
        }
      }
    });
  };

  const applyConsent = (next: ConsentState) => {
    const previous = consent;
    consent = next;
    purgeDisallowed();
    commit();
    try {
      handlers.onConsentChange?.(next, previous);
    } catch (cause) {
      report(
        new CookieManagerError('callback-failed', 'consent.onChange threw', undefined, { cause }),
      );
    }
  };

  const setConsent = (input: ConsentInput, source = 'api'): void => {
    const { state: next, serialized } = decideConsent(consent, input, source, consentConfig);
    batch(() => {
      write(
        consentConfig.cookieName,
        serialized,
        {
          maxAge: Math.round(consentConfig.maxAgeMs / 1000),
          sameSite: 'Lax',
          category: 'essential',
        },
        { encrypted: false, bypassConsent: true },
      );
      applyConsent(next);
    });
    broadcast();
  };

  const all = (on: boolean): ConsentInput =>
    Object.fromEntries(OPTIONAL_CATEGORIES.map((c) => [c, on]));
  const acceptAll = (source = 'banner') => {
    setConsent(all(true), source);
  };
  const rejectAll = (source = 'banner') => {
    setConsent(all(false), source);
  };
  /** Forget the decision, so `status` returns to `pending` and the banner shows again. */
  const resetConsent = () => {
    if (has(consentConfig.cookieName)) {
      removeRaw(consentConfig.cookieName);
      raw = backend.readAll();
      meta.delete(consentConfig.cookieName);
      persistMeta();
    }
    applyConsent(readConsent(undefined, consentConfig, gpc));
    broadcast();
  };
  const hasConsent = (category: CookieCategory) => allowed(category);

  // ---------------------------------------------------------------------------------------------
  // sync

  /** Re-read the jar. Called automatically on external changes; call it yourself after a `fetch` that sets cookies. */
  const refresh = (): void => {
    const next = backend.readAll();
    if (shallowEqual(next, raw)) return;
    const consentChanged = next[consentConfig.cookieName] !== raw[consentConfig.cookieName];
    raw = next;
    let metaChanged = false;
    for (const name of meta.keys()) {
      if (!Object.hasOwn(raw, name)) {
        meta.delete(name);
        metaChanged = true;
      }
    }
    if (metaChanged) persistMeta();
    if (consentChanged)
      applyConsent(readConsent(raw[consentConfig.cookieName], consentConfig, gpc));
    else commit();
  };

  let connections = 0;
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
      document.addEventListener('visibilitychange', onVisible);
      if (backend.kind === 'localStorage') window.addEventListener('storage', queueRefresh);
      cleanups.push(() => {
        window.removeEventListener('focus', queueRefresh);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('storage', queueRefresh);
      });
      teardown = () => {
        for (const c of cleanups) c();
      };
      refresh();
      if (consent.status === 'decided') purgeDisallowed();
    }
    let disconnected = false;
    return () => {
      if (disconnected) return;
      disconnected = true;
      connections--;
      if (connections === 0) {
        teardown?.();
        teardown = undefined;
      }
    };
  };

  /** Resolves once every encrypted cookie has been decrypted (or failed). */
  const whenReady = (): Promise<void> =>
    state.ready
      ? Promise.resolve()
      : new Promise((resolve) => {
          const unsubscribe = subscribe(() => {
            if (state.ready) {
              unsubscribe();
              resolve();
            }
          });
        });

  // ---------------------------------------------------------------------------------------------
  // utilities

  const getBudget = (): BudgetReport => {
    const sizes = state.list.map((c) => ({ name: c.name, bytes: c.bytes }));
    const headerBytes =
      sizes.reduce((sum, c) => sum + c.bytes, 0) + Math.max(0, sizes.length - 1) * 2;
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
    };
  };

  interface ExportedCookie {
    name: string;
    value: string;
    category?: CookieCategory | undefined;
    expiresAt?: number | null | undefined;
    path?: string | undefined;
    sameSite?: SameSite | undefined;
    secure?: boolean | undefined;
  }

  /** JSON snapshot of plain (non-encrypted, non-internal) cookies, with categories and attributes. */
  const exportCookies = (): string =>
    JSON.stringify(
      {
        format: 'react-cookie-manager',
        version: 2,
        exportedAt: new Date().toISOString(),
        cookies: state.list
          .filter((c) => !c.internal && !c.encrypted && c.value !== undefined)
          .map((c): ExportedCookie => ({
            name: c.name,
            value: c.value ?? '',
            category: c.category === 'unclassified' ? undefined : c.category,
            expiresAt: c.expiresAt,
            path: c.path,
            sameSite: c.sameSite,
            secure: c.secure,
          })),
      },
      null,
      2,
    );

  /** Import a snapshot from {@link exportCookies}, or a flat `{ name: value }` object (v1 format). Consent still applies. */
  const importCookies = (json: string): Record<string, WriteResult> => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return { '': fail('invalid-value', 'Not valid JSON.') };
    }
    const entries: ExportedCookie[] = [];
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      Array.isArray((parsed as { cookies?: unknown }).cookies)
    ) {
      for (const c of (parsed as { cookies: unknown[] }).cookies) {
        if (
          typeof c === 'object' &&
          c !== null &&
          typeof (c as ExportedCookie).name === 'string' &&
          typeof (c as ExportedCookie).value === 'string'
        ) {
          entries.push(c as ExportedCookie);
        }
      }
    } else if (typeof parsed === 'object' && parsed !== null) {
      for (const [name, value] of Object.entries(parsed))
        if (typeof value === 'string') entries.push({ name, value });
    } else {
      return { '': fail('invalid-value', 'Expected an object.') };
    }
    const categories = new Set<string>(['essential', ...OPTIONAL_CATEGORIES]);
    return batch(() =>
      Object.fromEntries(
        entries.map((c) => {
          if (typeof c.expiresAt === 'number' && c.expiresAt <= Date.now()) return [c.name, OK];
          return [
            c.name,
            set(c.name, c.value, {
              category: c.category && categories.has(c.category) ? c.category : 'essential',
              ...(typeof c.expiresAt === 'number' && { expires: c.expiresAt }),
              ...(typeof c.path === 'string' && { path: c.path }),
              ...(c.sameSite && { sameSite: c.sameSite }),
              ...(typeof c.secure === 'boolean' && { secure: c.secure }),
            }),
          ];
        }),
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
    getState: (): CookieManagerState => state,
    /** Initial state, used as the hydration snapshot. */
    getServerState: (): CookieManagerState => serverState,
    get storage(): StorageMechanism {
      return backend.kind;
    },
    encryptionEnabled,
    headerBudget,
    // reads
    get,
    has,
    getAll: () => state.cookies,
    getInfo,
    list: () => state.list,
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
