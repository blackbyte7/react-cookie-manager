import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { CookieManager, CookieManagerState } from '../core/manager';
import type {
  BudgetReport,
  ConsentInput,
  CookieCategory,
  CookieInfo,
  CookieOptions,
  WriteResult,
} from '../core/types';
import { useCookieManager } from './context';
import type { StandardSchemaV1 } from './standard-schema';

function useManagerState<T>(manager: CookieManager, select: (state: CookieManagerState) => T): T {
  return useSyncExternalStore(
    manager.subscribe,
    () => select(manager.getState()),
    () => select(manager.getServerState()),
  );
}

/** All cookies plus the manager's methods. Re-renders when any cookie value changes. */
export function useCookies() {
  const manager = useCookieManager();
  const cookies = useManagerState(manager, (s) => s.cookies);
  const ready = useManagerState(manager, (s) => s.ready);
  return useMemo(
    () => ({
      cookies,
      names: Object.keys(cookies),
      count: Object.keys(cookies).length,
      ready,
      storage: manager.storage,
      get: manager.get,
      has: manager.has,
      set: manager.set,
      update: manager.update,
      remove: manager.remove,
      setMany: manager.setMany,
      removeMany: manager.removeMany,
      clear: manager.clear,
      batch: manager.batch,
      setEncrypted: manager.setEncrypted,
      validate: manager.validate,
      getInfo: manager.getInfo,
      getBudget: manager.getBudget,
      exportCookies: manager.exportCookies,
      importCookies: manager.importCookies,
      generateCsrfToken: manager.generateCsrfToken,
      refresh: manager.refresh,
    }),
    [cookies, ready, manager],
  );
}

export interface UseCookieOptions<T> extends CookieOptions {
  /** Returned while the cookie is missing or invalid. */
  defaultValue?: T;
  /** Store as JSON. Implied by `schema`. */
  json?: boolean;
  /** Any Standard Schema (Zod, Valibot, ArkType...). Values that fail validation read as `defaultValue`. Must be synchronous. */
  schema?: StandardSchemaV1<unknown, T>;
  /** Custom decoding. Overrides `json`. */
  parse?: (raw: string) => T;
  /** Custom encoding. Overrides `json`. */
  serialize?: (value: T) => string;
  /** Called when a stored value can't be parsed or fails the schema. */
  onInvalid?: (raw: string, issues: readonly { message: string }[]) => void;
}

type Checked<T> = { ok: true; value: T } | { ok: false; issues: readonly { message: string }[] };

function makeCodec<T>(options: UseCookieOptions<T>) {
  const json = options.json === true || options.schema !== undefined;
  const check = (value: unknown): Checked<T> => {
    if (!options.schema) return { ok: true, value: value as T };
    const result = options.schema['~standard'].validate(value);
    if (result instanceof Promise) {
      return { ok: false, issues: [{ message: 'Async schemas are not supported for cookies.' }] };
    }
    return result.issues ? { ok: false, issues: result.issues } : { ok: true, value: result.value };
  };
  return {
    decode(raw: string | undefined): T | undefined {
      if (raw === undefined) return options.defaultValue;
      let value: unknown = raw;
      try {
        if (options.parse) value = options.parse(raw);
        else if (json) value = JSON.parse(raw);
      } catch (error) {
        options.onInvalid?.(raw, [
          { message: error instanceof Error ? error.message : 'Parse failed' },
        ]);
        return options.defaultValue;
      }
      const checked = check(value);
      if (!checked.ok) {
        options.onInvalid?.(raw, checked.issues);
        return options.defaultValue;
      }
      return checked.value;
    },
    encode(value: T): { ok: true; raw: string } | { ok: false; message: string } {
      const checked = check(value);
      if (!checked.ok)
        return { ok: false, message: checked.issues.map((i) => i.message).join('; ') };
      const raw = options.serialize
        ? options.serialize(checked.value)
        : json
          ? JSON.stringify(checked.value)
          : String(checked.value);
      return { ok: true, raw };
    },
  };
}

function cookieOptionsOf<T>(options: UseCookieOptions<T>): CookieOptions {
  const keys = [
    'maxAge',
    'expires',
    'path',
    'domain',
    'secure',
    'sameSite',
    'partitioned',
    'category',
  ] as const;
  const out: Record<string, unknown> = {};
  for (const key of keys) if (options[key] !== undefined) out[key] = options[key];
  return out;
}

export type SetCookieValue<T> = T | ((previous: T | undefined) => T);

function useCodecCookie<T>(name: string, options: UseCookieOptions<T>) {
  const manager = useCookieManager();
  // Setters always see the latest options without changing identity on every render.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const raw = useManagerState(manager, (s) => s.cookies[name]);
  // Re-decode only when the stored string changes, so object values keep a stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => makeCodec(options).decode(raw), [raw]);

  const encode = useCallback(
    (next: SetCookieValue<T>) => {
      const codec = makeCodec(optionsRef.current);
      const resolved =
        typeof next === 'function'
          ? (next as (previous: T | undefined) => T)(codec.decode(manager.get(name)))
          : next;
      const encoded = codec.encode(resolved);
      return { encoded, cookieOptions: cookieOptionsOf(optionsRef.current) };
    },
    [manager, name],
  );
  const remove = useCallback(() => manager.remove(name), [manager, name]);
  return { manager, value, encode, remove };
}

/**
 * One cookie as React state. Only re-renders when *this* cookie changes.
 *
 * ```tsx
 * const [theme, setTheme] = useCookie('theme', { defaultValue: 'system', category: 'functional' });
 * const [prefs, setPrefs] = useCookie('prefs', { schema: PrefsSchema, defaultValue: { lang: 'en' } });
 * ```
 */
export function useCookie<T = string>(
  name: string,
  options: UseCookieOptions<T> = {},
): [
  value: T | undefined,
  set: (next: SetCookieValue<T>, overrides?: CookieOptions) => WriteResult,
  remove: () => WriteResult,
] {
  const { manager, value, encode, remove } = useCodecCookie(name, options);
  const set = useCallback(
    (next: SetCookieValue<T>, overrides?: CookieOptions): WriteResult => {
      const { encoded, cookieOptions } = encode(next);
      if (!encoded.ok) return { ok: false, reason: 'invalid-value', message: encoded.message };
      return manager.set(name, encoded.raw, { ...cookieOptions, ...overrides });
    },
    [manager, name, encode],
  );
  return [value, set, remove];
}

/** Like {@link useCookie}, but the value is AES-GCM encrypted at rest. The setter is async. Requires `encryption` on the provider. */
export function useEncryptedCookie<T = string>(
  name: string,
  options: UseCookieOptions<T> = {},
): [
  value: T | undefined,
  set: (next: SetCookieValue<T>, overrides?: CookieOptions) => Promise<WriteResult>,
  remove: () => WriteResult,
  status: { pending: boolean; error: CookieInfo['error'] },
] {
  const { manager, value, encode, remove } = useCodecCookie(name, options);
  const pending = useManagerState(
    manager,
    (s) => s.list.find((c) => c.name === name)?.pending ?? false,
  );
  const error = useManagerState(manager, (s) => s.list.find((c) => c.name === name)?.error);
  const set = useCallback(
    (next: SetCookieValue<T>, overrides?: CookieOptions): Promise<WriteResult> => {
      const { encoded, cookieOptions } = encode(next);
      if (!encoded.ok) {
        return Promise.resolve({ ok: false, reason: 'invalid-value', message: encoded.message });
      }
      return manager.setEncrypted(name, encoded.raw, { ...cookieOptions, ...overrides });
    },
    [manager, name, encode],
  );
  const status = useMemo(() => ({ pending, error }), [pending, error]);
  return [value, set, remove, status];
}

/** Consent state and actions, for banners and settings pages. */
export function useConsent() {
  const manager = useCookieManager();
  const consent = useManagerState(manager, (s) => s.consent);
  return useMemo(
    () => ({
      ...consent,
      hasConsent: (category: CookieCategory) => consent.categories[category],
      setConsent: (input: ConsentInput, source?: string) => {
        manager.setConsent(input, source);
      },
      acceptAll: manager.acceptAll,
      rejectAll: manager.rejectAll,
      resetConsent: manager.resetConsent,
    }),
    [consent, manager],
  );
}

/** Detailed info for every cookie (category, size, expiry, flags). */
export function useCookieList(): readonly CookieInfo[] {
  return useManagerState(useCookieManager(), (s) => s.list);
}

/** Request-header budget, recomputed when cookies change. */
export function useCookieBudget(): BudgetReport {
  const manager = useCookieManager();
  const list = useManagerState(manager, (s) => s.list);
  // `list` identity is the change signal; the budget is derived from manager state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => manager.getBudget(), [manager, list]);
}
