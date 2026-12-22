import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { CookieManager, CookieManagerState } from '../core/manager';
import type {
  BudgetReport,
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

interface CookieHookOptions extends CookieOptions {
  /** Called when a stored value can't be parsed or fails the schema. */
  onInvalid?: (raw: string, issues: readonly { message: string }[]) => void;
}

/** How to turn the cookie string into a `T` and back. */
export interface CookieCodec<T> {
  /** Store as JSON. Implied by `schema`. */
  json?: boolean;
  /** Any Standard Schema (Zod, Valibot, ArkType...). Values that fail validation read as `defaultValue`. Must be synchronous. */
  schema?: StandardSchemaV1<unknown, T>;
  /** Custom decoding. Overrides `json`. */
  parse?: (raw: string) => T;
  /** Custom encoding. Overrides `json`. */
  serialize?: (value: T) => string;
}

/** Without a codec, a cookie is a string and nothing else. */
type StringOptions = CookieHookOptions & { [K in keyof CookieCodec<never>]?: undefined };
/** Anything other than a string needs a way to be decoded. Here the codec itself says what `T` is... */
type TypedCodecOptions<T> = CookieHookOptions &
  CookieCodec<T> &
  ({ schema: StandardSchemaV1<unknown, T> } | { parse: (raw: string) => T });
/** ...while plain JSON takes it from `defaultValue` or an explicit type argument. */
type JsonOptions<T> = CookieHookOptions & CookieCodec<T> & { json: true };

/** Options for {@link useCookie} and {@link useEncryptedCookie}. */
export type UseCookieOptions<T> = CookieHookOptions &
  CookieCodec<T> & {
    /** Returned while the cookie is missing or invalid. */
    defaultValue?: T;
  };

interface Decoded<T> {
  value: T | undefined;
  issues?: readonly { message: string }[];
}

function makeCodec<T>(options: UseCookieOptions<T>) {
  const json = options.json === true || options.schema !== undefined;
  const check = (value: unknown): Decoded<T> => {
    if (!options.schema) return { value: value as T };
    const result = options.schema['~standard'].validate(value);
    if (result instanceof Promise) {
      return {
        value: undefined,
        issues: [{ message: 'Async schemas are not supported for cookies.' }],
      };
    }
    return result.issues ? { value: undefined, issues: result.issues } : { value: result.value };
  };
  return {
    decode(raw: string | undefined): Decoded<T> {
      if (raw === undefined) return { value: options.defaultValue };
      let decoded: Decoded<T>;
      try {
        decoded = check(
          options.parse ? options.parse(raw) : json ? (JSON.parse(raw) as unknown) : raw,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Parse failed';
        decoded = { value: undefined, issues: [{ message }] };
      }
      return decoded.issues ? { ...decoded, value: options.defaultValue } : decoded;
    },
    encode(input: T): { ok: true; raw: string } | { ok: false; message: string } {
      const { value, issues } = check(input);
      if (issues) return { ok: false, message: issues.map((i) => i.message).join('; ') };
      const raw = options.serialize
        ? options.serialize(value as T)
        : json
          ? JSON.stringify(value)
          : String(value);
      return { ok: true, raw };
    },
  };
}

function cookieOptionsOf<T>(options: UseCookieOptions<T>): CookieOptions {
  const { maxAge, expires, path, domain, secure, sameSite, partitioned, category } = options;
  return { maxAge, expires, path, domain, secure, sameSite, partitioned, category };
}

/** `Read` is what the hook returns: `T` with a `defaultValue`, `T | undefined` without. */
export type SetCookieValue<T, Read = T | undefined> = T | ((previous: Read) => T);

function useCodecCookie<T>(name: string, options: UseCookieOptions<T>) {
  const manager = useCookieManager();
  // Setters always see the latest options without changing identity on every render.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const raw = useManagerState(manager, (s) => s.cookies[name]);
  // Decode again only when the stored string changes, so object values keep a stable identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const decoded = useMemo(() => makeCodec(options).decode(raw), [name, raw]);

  useEffect(() => {
    if (raw !== undefined && decoded.issues) optionsRef.current.onInvalid?.(raw, decoded.issues);
  }, [raw, decoded]);

  const encode = useCallback(
    (next: SetCookieValue<T>) => {
      const codec = makeCodec(optionsRef.current);
      const resolved =
        typeof next === 'function'
          ? (next as (previous: T | undefined) => T)(codec.decode(manager.get(name)).value)
          : next;
      const encoded = codec.encode(resolved);
      return { encoded, cookieOptions: cookieOptionsOf(optionsRef.current) };
    },
    [manager, name],
  );
  const remove = useCallback(() => manager.remove(name), [manager, name]);
  return { manager, value: decoded.value, encode, remove };
}

type CookieState<T, Read> = [
  value: Read,
  set: (next: SetCookieValue<T, Read>, overrides?: CookieOptions) => WriteResult,
  remove: () => WriteResult,
];

/**
 * One cookie as React state. Only re-renders when *this* cookie changes.
 *
 * ```tsx
 * const [theme, setTheme] = useCookie('theme', { defaultValue: 'system', category: 'functional' });
 * const [prefs, setPrefs] = useCookie('prefs', { schema: PrefsSchema, defaultValue: { lang: 'en' } });
 * ```
 */
export function useCookie<T extends string = string>(
  name: string,
  options: StringOptions & { defaultValue: NoInfer<T> },
): CookieState<T, T>;
export function useCookie<T extends string = string>(
  name: string,
  options?: StringOptions & { defaultValue?: undefined },
): CookieState<T, T | undefined>;
export function useCookie<T>(
  name: string,
  options: TypedCodecOptions<T> & { defaultValue: NoInfer<T> },
): CookieState<T, T>;
// Not merged with the one above: a union would infer `T` from `defaultValue` too, and widen a
// schema's `'en' | 'de'` to `string`.
export function useCookie<T>(
  name: string,
  // eslint-disable-next-line @typescript-eslint/unified-signatures
  options: JsonOptions<T> & { defaultValue: T },
): CookieState<T, T>;
export function useCookie<T>(
  name: string,
  options: (TypedCodecOptions<T> | JsonOptions<T>) & { defaultValue?: undefined },
): CookieState<T, T | undefined>;
export function useCookie<T>(
  name: string,
  options: UseCookieOptions<T> = {},
): CookieState<T, T | undefined> {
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

type EncryptedCookieState<T, Read> = [
  value: Read,
  set: (next: SetCookieValue<T, Read>, overrides?: CookieOptions) => Promise<WriteResult>,
  remove: () => WriteResult,
  status: { pending: boolean; error: CookieInfo['error'] },
];

/** Like {@link useCookie}, but the value is AES-GCM encrypted at rest. The setter is async. Requires `encryption` on the provider. */
export function useEncryptedCookie<T extends string = string>(
  name: string,
  options: StringOptions & { defaultValue: NoInfer<T> },
): EncryptedCookieState<T, T>;
export function useEncryptedCookie<T extends string = string>(
  name: string,
  options?: StringOptions & { defaultValue?: undefined },
): EncryptedCookieState<T, T | undefined>;
export function useEncryptedCookie<T>(
  name: string,
  options: TypedCodecOptions<T> & { defaultValue: NoInfer<T> },
): EncryptedCookieState<T, T>;
// Not merged with the one above: a union would infer `T` from `defaultValue` too, and widen a
// schema's `'en' | 'de'` to `string`.
export function useEncryptedCookie<T>(
  name: string,
  // eslint-disable-next-line @typescript-eslint/unified-signatures
  options: JsonOptions<T> & { defaultValue: T },
): EncryptedCookieState<T, T>;
export function useEncryptedCookie<T>(
  name: string,
  options: (TypedCodecOptions<T> | JsonOptions<T>) & { defaultValue?: undefined },
): EncryptedCookieState<T, T | undefined>;
export function useEncryptedCookie<T>(
  name: string,
  options: UseCookieOptions<T> = {},
): EncryptedCookieState<T, T | undefined> {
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
  const hydrated = useManagerState(manager, (s) => s.hydrated);
  return useMemo(
    () => ({
      ...consent,
      /**
       * `false` in server-rendered HTML and while hydrating, when the visitor's cookies aren't
       * known. Wait for it before showing a banner, or people who already decided see it flash.
       */
      hydrated,
      hasConsent: (category: CookieCategory) => consent.categories[category],
      setConsent: manager.setConsent,
      acceptAll: manager.acceptAll,
      rejectAll: manager.rejectAll,
      resetConsent: manager.resetConsent,
    }),
    [consent, hydrated, manager],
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
