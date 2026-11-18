import type {
  CookieCategory,
  CookieOptions,
  SameSite,
  SerializeOptions,
  ValidationIssue,
} from './types';

/** Browsers guarantee at least 4096 bytes for `name=value` (RFC 6265bis §5.6). */
export const COOKIE_MAX_BYTES = 4096;
/** Common server limit for the whole request header block (nginx `large_client_header_buffers`, Apache `LimitRequestFieldSize`). */
export const DEFAULT_HEADER_BUDGET = 8192;
/** Browsers clamp `Max-Age`/`Expires` to 400 days (RFC 6265bis §5.5). */
export const MAX_COOKIE_LIFETIME_SECONDS = 400 * 24 * 60 * 60;

// RFC 6265 `token`: any CHAR except CTLs and separators.
const NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// No CTLs and no `;` in attribute values (prevents attribute injection).
// eslint-disable-next-line no-control-regex
const ATTR_UNSAFE_RE = /[;\u0000-\u001f\u007f]/;
const DOMAIN_RE = /^\.?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

const encoder = new TextEncoder();
export const byteLength = (s: string): number => encoder.encode(s).length;

/** RFC 6265 §5.1.4 path-match. */
export function pathMatches(cookiePath: string, requestPath: string): boolean {
  if (cookiePath === requestPath || cookiePath === '/') return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith('/') || requestPath.charAt(cookiePath.length) === '/';
}

export const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Encode a value for a cookie. Like `encodeURIComponent`, but keeps characters that are legal in a
 * cookie-octet so JSON and base64url stay compact and readable.
 */
export const encodeValue = (value: string): string =>
  // Same trick as js-cookie: decode the escapes for characters that are legal cookie-octets, keep
  // `;`, `,`, `"`, `\`, space and `%` encoded.
  encodeURIComponent(value).replace(/%(2[346BF]|3[AC-F]|40|5[BDE]|60|7[BCD])/g, decodeURIComponent);

/**
 * Parse a `Cookie` header or `document.cookie` string. The first occurrence of a name wins, which
 * matches browser ordering (longest path first).
 */
export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (!name || Object.hasOwn(out, name)) continue;
    let value = part.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"'))
      value = value.slice(1, -1);
    out[name] = safeDecode(value);
  }
  return out;
}

/** All values for a name (a jar can hold the same name for different paths/domains). */
export function parseAllOccurrences(header: string, name: string): string[] {
  const values: string[] = [];
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq !== -1 && part.slice(0, eq).trim() === name) values.push(part.slice(eq + 1).trim());
  }
  return values;
}

export const normalizeSameSite = (value: string | undefined): SameSite | undefined => {
  if (value === undefined) return undefined;
  const lower = value.toLowerCase();
  if (lower === 'strict') return 'Strict';
  if (lower === 'lax') return 'Lax';
  if (lower === 'none') return 'None';
  return undefined;
};

export interface ValidationContext {
  /** `true` on HTTPS (and localhost, where browsers allow Secure cookies). */
  secureContext: boolean;
  /** Current hostname, used to check `domain`. */
  hostname?: string | undefined;
  /** `true` when writing from browser JavaScript (enables HttpOnly checks). */
  fromScript: boolean;
  /** What `secure` defaults to when not given. Defaults to `secureContext`. */
  defaultSecure?: boolean | undefined;
  /** Current page path, used to warn about cookies scoped elsewhere. */
  pathname?: string | undefined;
}

/**
 * Check a cookie against the rules browsers enforce silently. Errors mean the browser would reject
 * or drop the cookie (or the input is unsafe); warnings are surprising-but-legal behaviour.
 */
export function validateCookie(
  name: string,
  value: unknown,
  options: CookieOptions & { httpOnly?: boolean },
  ctx: ValidationContext,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const error = (
    field: ValidationIssue['field'],
    reason: NonNullable<ValidationIssue['reason']>,
    message: string,
  ) => issues.push({ severity: 'error', reason, field, message });
  const warn = (field: ValidationIssue['field'], message: string) =>
    issues.push({ severity: 'warning', field, message });

  if (typeof name !== 'string' || !NAME_RE.test(name)) {
    error(
      'name',
      'invalid-name',
      'Cookie names must be non-empty RFC 6265 tokens: no spaces, quotes, or any of ()<>@,;:\\/[]?={}.',
    );
  }
  if (typeof value !== 'string') {
    error('value', 'invalid-value', 'Cookie values must be strings.');
  }

  if (options.httpOnly && ctx.fromScript) {
    error(
      'httpOnly',
      'httponly-from-js',
      'HttpOnly cookies can only be set by a server (Set-Cookie). Browsers drop them when set from JavaScript.',
    );
  }

  const path = options.path ?? '/';
  if (!path.startsWith('/') || ATTR_UNSAFE_RE.test(path)) {
    error(
      'path',
      'invalid-attribute',
      'Path must start with "/" and must not contain ";" or control characters.',
    );
  } else if (ctx.pathname !== undefined && !pathMatches(path, ctx.pathname)) {
    warn('path', `The cookie won't be visible on this page (${ctx.pathname}), only under ${path}.`);
  }

  if (options.domain !== undefined) {
    const domain = options.domain;
    if (!DOMAIN_RE.test(domain)) {
      error('domain', 'invalid-attribute', `"${domain}" is not a valid domain.`);
    } else if (ctx.hostname) {
      const bare = domain.replace(/^\./, '').toLowerCase();
      const host = ctx.hostname.toLowerCase();
      if (host !== bare && !host.endsWith(`.${bare}`)) {
        error(
          'domain',
          'invalid-attribute',
          `Domain "${domain}" doesn't match the current host "${ctx.hostname}". The browser would reject the cookie.`,
        );
      } else {
        warn(
          'domain',
          'Setting a domain makes the cookie visible to every subdomain. Leave it empty for a host-only cookie.',
        );
      }
    }
  }

  if (options.maxAge !== undefined) {
    if (!Number.isFinite(options.maxAge)) {
      error('maxAge', 'invalid-attribute', 'maxAge must be a finite number of seconds.');
    } else if (options.maxAge > MAX_COOKIE_LIFETIME_SECONDS) {
      warn(
        'maxAge',
        'Browsers cap cookie lifetime at 400 days, so the cookie will expire sooner than requested.',
      );
    }
  } else if (options.expires !== undefined) {
    const ts = options.expires instanceof Date ? options.expires.getTime() : options.expires;
    if (!Number.isFinite(ts)) {
      error('expires', 'invalid-attribute', 'expires must be a valid Date or epoch milliseconds.');
    } else if (ts - Date.now() > MAX_COOKIE_LIFETIME_SECONDS * 1000) {
      warn(
        'expires',
        'Browsers cap cookie lifetime at 400 days, so the cookie will expire sooner than requested.',
      );
    }
  }

  const sameSite = options.sameSite === undefined ? 'Lax' : normalizeSameSite(options.sameSite);
  if (sameSite === undefined) {
    error('sameSite', 'invalid-attribute', 'sameSite must be "Strict", "Lax" or "None".');
  }
  const secure = options.secure ?? ctx.defaultSecure ?? ctx.secureContext;

  if (sameSite === 'None' && !secure) {
    error(
      'sameSite',
      'samesite-none-requires-secure',
      'SameSite=None cookies must also be Secure.',
    );
  }
  if (options.partitioned && !secure) {
    error(
      'partitioned',
      'partitioned-requires-secure',
      'Partitioned (CHIPS) cookies must be Secure.',
    );
  }
  if (secure && !ctx.secureContext && ctx.fromScript) {
    error('secure', 'secure-requires-https', 'Secure cookies can only be set from an HTTPS page.');
  }

  const lowerName = typeof name === 'string' ? name.toLowerCase() : '';
  if (lowerName.startsWith('__secure-') && !secure) {
    error('name', 'prefix-violation', 'Cookies prefixed with __Secure- must be Secure.');
  }
  if (lowerName.startsWith('__host-')) {
    if (!secure || path !== '/' || options.domain !== undefined) {
      error(
        'name',
        'prefix-violation',
        'Cookies prefixed with __Host- must be Secure, use path "/" and have no domain.',
      );
    }
  }

  if (typeof name === 'string' && typeof value === 'string') {
    const bytes = byteLength(name) + 1 + byteLength(encodeValue(value));
    if (bytes > COOKIE_MAX_BYTES) {
      error(
        'value',
        'too-large',
        `Cookie is ${bytes} bytes once encoded; browsers reject anything over ${COOKIE_MAX_BYTES}.`,
      );
    }
  }

  return issues;
}

/** Build a cookie string. Use it for `document.cookie` or server-side `Set-Cookie` headers. Input is not validated, so call {@link validateCookie} first. */
export function serializeCookie(
  name: string,
  value: string,
  options: SerializeOptions = {},
): string {
  let out = `${name}=${encodeValue(value)}`;
  if (options.maxAge !== undefined) {
    out += `; Max-Age=${Math.trunc(options.maxAge)}`;
  } else if (options.expires !== undefined) {
    const date = options.expires instanceof Date ? options.expires : new Date(options.expires);
    out += `; Expires=${date.toUTCString()}`;
  }
  out += `; Path=${options.path ?? '/'}`;
  if (options.domain) out += `; Domain=${options.domain}`;
  const sameSite = normalizeSameSite(options.sameSite ?? 'Lax');
  if (sameSite) out += `; SameSite=${sameSite}`;
  if (options.secure) out += '; Secure';
  if (options.partitioned) out += '; Partitioned';
  if (options.httpOnly) out += '; HttpOnly';
  return out;
}

/**
 * Known first- and third-party cookie names, so revoking consent also purges cookies set by
 * common analytics and ad scripts, not only the ones this app wrote.
 */
export const KNOWN_COOKIE_PATTERNS: readonly {
  pattern: RegExp;
  category: CookieCategory;
  vendor: string;
}[] = [
  { pattern: /^_ga(_.+)?$/, category: 'analytics', vendor: 'Google Analytics' },
  { pattern: /^_gid$|^_gat/, category: 'analytics', vendor: 'Google Analytics' },
  { pattern: /^_hj/, category: 'analytics', vendor: 'Hotjar' },
  { pattern: /^_clck$|^_clsk$/, category: 'analytics', vendor: 'Microsoft Clarity' },
  { pattern: /^_pk_(id|ses)/, category: 'analytics', vendor: 'Matomo' },
  { pattern: /^mp_.+_mixpanel$/, category: 'analytics', vendor: 'Mixpanel' },
  { pattern: /^ajs_/, category: 'analytics', vendor: 'Segment' },
  { pattern: /^amp_/, category: 'analytics', vendor: 'Amplitude' },
  { pattern: /^ph_.+_posthog$/, category: 'analytics', vendor: 'PostHog' },
  { pattern: /^_gcl_/, category: 'marketing', vendor: 'Google Ads' },
  { pattern: /^_fbp$|^_fbc$/, category: 'marketing', vendor: 'Meta Pixel' },
  { pattern: /^_ttp$/, category: 'marketing', vendor: 'TikTok Pixel' },
  { pattern: /^_uet(sid|vid)$/, category: 'marketing', vendor: 'Microsoft Ads' },
  { pattern: /^li_fat_id$|^_li_/, category: 'marketing', vendor: 'LinkedIn Insight' },
  { pattern: /^_rdt_uuid$/, category: 'marketing', vendor: 'Reddit Pixel' },
  { pattern: /^_pin_unauth$/, category: 'marketing', vendor: 'Pinterest Tag' },
];

const PREFIX_CATEGORIES: readonly [string, CookieCategory][] = [
  ['essential_', 'essential'],
  ['functional_', 'functional'],
  ['analytics_', 'analytics'],
  ['marketing_', 'marketing'],
];

/** Guess a category for a cookie this app didn't write: known vendor patterns first, then `category_` name prefixes. */
export function categorizeCookie(name: string): CookieCategory | undefined {
  for (const { pattern, category } of KNOWN_COOKIE_PATTERNS)
    if (pattern.test(name)) return category;
  for (const [prefix, category] of PREFIX_CATEGORIES) if (name.startsWith(prefix)) return category;
  return undefined;
}

/** `foo.bar.example.com` → `['foo.bar.example.com', 'bar.example.com', 'example.com']`, used to purge cookies whose domain we don't know. */
export function domainCandidates(hostname: string): string[] {
  const parts = hostname.split('.');
  if (parts.length < 2 || /^\d+$/.test(parts.at(-1) ?? '')) return [hostname];
  const out: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(parts.slice(i).join('.'));
  return out;
}
