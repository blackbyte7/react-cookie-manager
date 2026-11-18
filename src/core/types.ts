export const COOKIE_CATEGORIES = {
  ESSENTIAL: 'essential',
  FUNCTIONAL: 'functional',
  ANALYTICS: 'analytics',
  MARKETING: 'marketing',
} as const;

export type CookieCategory = (typeof COOKIE_CATEGORIES)[keyof typeof COOKIE_CATEGORIES];

/** Categories that need consent. `essential` cookies are always allowed. */
export type OptionalCategory = Exclude<CookieCategory, 'essential'>;

export type SameSite = 'Strict' | 'Lax' | 'None';

export type StorageMechanism = 'cookies' | 'localStorage' | 'memory';

/** Attributes accepted when writing a cookie from the browser. */
export interface CookieOptions {
  /** Lifetime in seconds. Browsers cap this at 400 days. */
  maxAge?: number;
  /** Absolute expiry as a `Date` or epoch milliseconds. Ignored when `maxAge` is set. */
  expires?: Date | number;
  /** Defaults to `/`. */
  path?: string;
  /** Leave unset for a host-only cookie (recommended). */
  domain?: string;
  /** Defaults to `true` when the page is served over HTTPS. */
  secure?: boolean;
  /** Defaults to `Lax`. Case-insensitive. */
  sameSite?: SameSite | Lowercase<SameSite>;
  /** CHIPS partitioned cookie. Requires `secure`. */
  partitioned?: boolean;
  /** Consent category. Defaults to `essential`. */
  category?: CookieCategory;
}

/** Options for {@link serializeCookie}, which can also build server-side `Set-Cookie` headers. */
export interface SerializeOptions extends Omit<CookieOptions, 'category'> {
  /** Only valid server-side. Browsers drop cookies written with HttpOnly from JavaScript. */
  httpOnly?: boolean;
}

export type WriteFailureReason =
  | 'invalid-name'
  | 'invalid-value'
  | 'invalid-attribute'
  | 'httponly-from-js'
  | 'prefix-violation'
  | 'samesite-none-requires-secure'
  | 'partitioned-requires-secure'
  | 'secure-requires-https'
  | 'too-large'
  | 'no-consent'
  | 'rejected-by-browser'
  | 'storage-error'
  | 'encryption-unavailable';

export type WriteResult = { ok: true } | { ok: false; reason: WriteFailureReason; message: string };

export interface ValidationIssue {
  severity: 'error' | 'warning';
  /** Present for errors. Warnings don't block the write. */
  reason?: WriteFailureReason;
  field: 'name' | 'value' | keyof CookieOptions | 'httpOnly';
  message: string;
}

/** Everything the manager knows about one cookie. */
export interface CookieInfo {
  name: string;
  /** Decoded and, for encrypted cookies, decrypted value. `undefined` while decryption is pending or failed. */
  value: string | undefined;
  category: CookieCategory | 'unclassified';
  /** `true` if this app wrote the cookie through the manager, so its attributes are known. */
  managed: boolean;
  encrypted: boolean;
  /** Bytes this cookie adds to every request's `Cookie` header (`name=value`). */
  bytes: number;
  /** Epoch ms, `null` for session cookies, `undefined` when unknown (external cookie). */
  expiresAt: number | null | undefined;
  path?: string | undefined;
  domain?: string | undefined;
  secure?: boolean | undefined;
  sameSite?: SameSite | undefined;
  partitioned?: boolean | undefined;
  updatedAt?: number | undefined;
  /** Known third-party vendor, for cookies matched by {@link KNOWN_COOKIE_PATTERNS}. */
  vendor?: string | undefined;
  /** `true` for the manager's own consent-record cookie. */
  internal: boolean;
  /** Decryption is still in progress. */
  pending: boolean;
  error?: 'decrypt-failed' | undefined;
}

export interface BudgetReport {
  /** Bytes of the `Cookie` request header value this page sends (JS-visible cookies only). */
  headerBytes: number;
  /** Configured header budget, defaults to 8192 (nginx/Apache default). */
  limit: number;
  /** 0-100+ */
  percent: number;
  level: 'ok' | 'warn' | 'critical';
  cookieCount: number;
  perCookieLimit: number;
  largest: { name: string; bytes: number }[];
  /** Cookies within 10% of the per-cookie limit. */
  nearLimit: string[];
}

export interface ConsentState {
  /** `pending` until the user decides, or after the record expires or the policy version changes. */
  status: 'pending' | 'decided';
  categories: Record<CookieCategory, boolean>;
  version: string;
  updatedAt: number | null;
  expiresAt: number | null;
  source: string | null;
  /** `true` when the browser sends a Global Privacy Control signal. */
  gpc: boolean;
  /** Categories the user can't enable (for example marketing under GPC). */
  locked: OptionalCategory[];
}

export type ConsentInput = Partial<Record<OptionalCategory, boolean>>;
