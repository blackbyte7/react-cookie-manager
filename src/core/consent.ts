import type { ConsentInput, ConsentState, CookieCategory, OptionalCategory } from './types';

export const OPTIONAL_CATEGORIES: readonly OptionalCategory[] = [
  'functional',
  'analytics',
  'marketing',
];

export interface ConsentOptions {
  /**
   * Your cookie-policy version. If it changes, stored consent no longer counts and `status` goes
   * back to `pending`, so the banner asks again.
   */
  version?: string;
  /** How long a decision is valid before asking again. Defaults to 182 days (about 6 months). */
  maxAgeDays?: number;
  /** Name of the first-party cookie holding the consent record (readable by your server). */
  cookieName?: string;
  /**
   * How to treat the Global Privacy Control signal (`navigator.globalPrivacyControl`):
   * - `lock` (default): marketing stays off and can't be enabled
   * - `default`: marketing defaults to off, but the user may opt in
   * - `ignore`: GPC is not considered
   */
  gpc?: 'lock' | 'default' | 'ignore';
  /** Delete cookies in a category when its consent is revoked. Defaults to `true`. */
  purgeOnRevoke?: boolean;
  /** Called after every consent change, for example to forward to Google Consent Mode. */
  onChange?: (next: ConsentState, previous: ConsentState) => void;
}

export const DEFAULT_CONSENT_COOKIE = 'rcm_consent';
export const DEFAULT_CONSENT_VERSION = '1';
const DAY = 24 * 60 * 60 * 1000;

interface ConsentRecord {
  /** policy version */
  v: string;
  /** updatedAt */
  t: number;
  /** expiresAt */
  x: number;
  /** source */
  s: string;
  f: 0 | 1;
  a: 0 | 1;
  m: 0 | 1;
}

const isRecord = (value: unknown): value is ConsentRecord => {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.v === 'string' &&
    typeof r.t === 'number' &&
    typeof r.x === 'number' &&
    typeof r.s === 'string' &&
    [r.f, r.a, r.m].every((b) => b === 0 || b === 1)
  );
};

export const detectGpc = (): boolean =>
  typeof navigator !== 'undefined' &&
  (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export interface ResolvedConsentConfig {
  version: string;
  maxAgeMs: number;
  cookieName: string;
  gpcMode: 'lock' | 'default' | 'ignore';
  purgeOnRevoke: boolean;
  onChange: ConsentOptions['onChange'];
}

export const resolveConsentConfig = (options: ConsentOptions = {}): ResolvedConsentConfig => ({
  version: options.version ?? DEFAULT_CONSENT_VERSION,
  maxAgeMs: (options.maxAgeDays ?? 182) * DAY,
  cookieName: options.cookieName ?? DEFAULT_CONSENT_COOKIE,
  gpcMode: options.gpc ?? 'lock',
  purgeOnRevoke: options.purgeOnRevoke ?? true,
  onChange: options.onChange,
});

const categoriesFrom = (
  input: Record<OptionalCategory, boolean>,
): Record<CookieCategory, boolean> => ({
  essential: true,
  ...input,
});

/** Turn the raw consent cookie into state. Anything missing, malformed, expired or for another policy version counts as `pending`. */
export function readConsent(
  raw: string | undefined,
  config: ResolvedConsentConfig,
  gpc: boolean,
  now = Date.now(),
): ConsentState {
  const gpcApplies = gpc && config.gpcMode !== 'ignore';
  const locked: OptionalCategory[] = gpcApplies && config.gpcMode === 'lock' ? ['marketing'] : [];
  const base = { version: config.version, gpc: gpcApplies, locked };

  let record: ConsentRecord | undefined;
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isRecord(parsed)) record = parsed;
    } catch {
      // malformed, so treat it as no decision
    }
  }

  if (record?.v !== config.version || record.x <= now) {
    return {
      ...base,
      status: 'pending',
      categories: categoriesFrom({ functional: false, analytics: false, marketing: false }),
      updatedAt: null,
      expiresAt: null,
      source: null,
    };
  }

  return {
    ...base,
    status: 'decided',
    categories: categoriesFrom({
      functional: record.f === 1,
      analytics: record.a === 1,
      marketing: record.m === 1 && !locked.includes('marketing'),
    }),
    updatedAt: record.t,
    expiresAt: record.x,
    source: record.s,
  };
}

/** Apply a decision. Locked categories are forced off. Returns the new state and the cookie value to store. */
export function decideConsent(
  previous: ConsentState,
  input: ConsentInput,
  source: string,
  config: ResolvedConsentConfig,
  now = Date.now(),
): { state: ConsentState; serialized: string } {
  const pick = (c: OptionalCategory) =>
    previous.locked.includes(c) ? false : (input[c] ?? previous.categories[c]);
  const categories = categoriesFrom({
    functional: pick('functional'),
    analytics: pick('analytics'),
    marketing: pick('marketing'),
  });
  const expiresAt = now + config.maxAgeMs;
  const record: ConsentRecord = {
    v: config.version,
    t: now,
    x: expiresAt,
    s: source,
    f: categories.functional ? 1 : 0,
    a: categories.analytics ? 1 : 0,
    m: categories.marketing ? 1 : 0,
  };
  return {
    state: { ...previous, status: 'decided', categories, updatedAt: now, expiresAt, source },
    serialized: JSON.stringify(record),
  };
}

export type GoogleConsentValue = 'granted' | 'denied';

/** Google Consent Mode v2 parameters, ready for `gtag('consent', 'update', ...)`. */
export interface GoogleConsentMode {
  ad_storage: GoogleConsentValue;
  ad_user_data: GoogleConsentValue;
  ad_personalization: GoogleConsentValue;
  analytics_storage: GoogleConsentValue;
  functionality_storage: GoogleConsentValue;
  personalization_storage: GoogleConsentValue;
  security_storage: GoogleConsentValue;
}

/** Map consent state to Google Consent Mode v2. */
export function toGoogleConsentMode(consent: Pick<ConsentState, 'categories'>): GoogleConsentMode {
  const g = (on: boolean): GoogleConsentValue => (on ? 'granted' : 'denied');
  const { functional, analytics, marketing } = consent.categories;
  return {
    ad_storage: g(marketing),
    ad_user_data: g(marketing),
    ad_personalization: g(marketing),
    analytics_storage: g(analytics),
    functionality_storage: g(functional),
    personalization_storage: g(functional),
    security_storage: 'granted',
  };
}
