import { useConsent } from '@blackbyte7/react-cookie-manager';
import { Cookie } from 'lucide-react';
import { useId } from 'react';
import { href } from '../lib/router';

/**
 * Built only with the headless `useConsent()` hook. "Reject all" is exactly as prominent as
 * "Accept all", as EU regulators (EDPB, CNIL) require.
 */
export function ConsentBanner() {
  const consent = useConsent();
  const titleId = useId();
  if (!consent.hydrated || consent.status !== 'pending') return null;

  return (
    <aside className="banner" role="region" aria-labelledby={titleId}>
      <Cookie aria-hidden size={28} className="banner-icon" />
      <div className="banner-text">
        <h2 id={titleId}>This demo asks before it remembers you</h2>
        <p>
          Essential cookies keep the demo working. With your consent, functional cookies remember
          your theme and preferences. Nothing leaves this page: there are no analytics or ad
          scripts.
          {consent.gpc && ' Your browser sends Global Privacy Control, so marketing stays off.'}
        </p>
      </div>
      <div className="banner-actions">
        <button
          className="btn"
          onClick={() => {
            consent.rejectAll();
          }}
        >
          Reject all
        </button>
        <a className="btn btn-ghost" href={href('consent')}>
          Customize
        </a>
        <button
          className="btn"
          onClick={() => {
            consent.acceptAll();
          }}
        >
          Accept all
        </button>
      </div>
    </aside>
  );
}
