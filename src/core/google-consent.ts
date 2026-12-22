import type { CookieManager } from './manager';
import type { ConsentState } from './types';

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

export type Gtag = (
  command: 'consent',
  action: 'default' | 'update',
  params: GoogleConsentMode & { wait_for_update?: number },
) => void;

export interface GoogleConsentOptions {
  /** How long Google tags wait for the visitor's stored choice, in ms. Defaults to 500. */
  waitForUpdate?: number;
  /** Defaults to `window.gtag`, or a `window.dataLayer` push if that doesn't exist yet. */
  gtag?: Gtag;
}

const defaultGtag = (): Gtag => {
  const w = window as Window & { gtag?: Gtag; dataLayer?: unknown[] };
  if (w.gtag) return w.gtag;
  const dataLayer = (w.dataLayer ??= []);
  return function () {
    // Google's tag only recognizes a real `arguments` object, not an array.
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  };
};

/**
 * Keep Google Consent Mode in step with the manager: everything denied by default, then the stored
 * decision (Google forgets it between page loads), then every later change. Call it once, before
 * the Google tag loads. Returns a function that stops it.
 */
export function connectGoogleConsentMode(
  manager: Pick<CookieManager, 'getConsent' | 'subscribe'>,
  { waitForUpdate = 500, gtag }: GoogleConsentOptions = {},
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const send = gtag ?? defaultGtag();
  const denied = toGoogleConsentMode({
    categories: { essential: true, functional: false, analytics: false, marketing: false },
  });
  send('consent', 'default', { ...denied, wait_for_update: waitForUpdate });

  let last: string | undefined;
  const update = () => {
    const consent = manager.getConsent();
    if (consent.status === 'pending' && last === undefined) return;
    const next = toGoogleConsentMode(consent);
    const key = JSON.stringify(next);
    if (key === last) return;
    last = key;
    send('consent', 'update', next);
  };
  update();
  return manager.subscribe(update);
}
