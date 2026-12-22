import {
  ConsentGate,
  type OptionalCategory,
  toGoogleConsentMode,
  useConsent,
} from '@blackbyte7/react-cookie-manager';
import { ChartColumn, RotateCcw } from 'lucide-react';
import { Badge, Card, CodeBlock, Switch } from '../components/ui';
import { useConsentLog } from '../lib/consentLog';
import { formatDate, formatRelative } from '../lib/format';

const CATEGORY_COPY: Record<OptionalCategory, { title: string; body: string }> = {
  functional: {
    title: 'Functional',
    body: 'Remembers choices such as theme, language and layout. In this demo: the theme switcher and the typed preferences cookie.',
  },
  analytics: {
    title: 'Analytics',
    body: 'Measures how the site is used. Revoking deletes known analytics cookies too (_ga, _gid, _hj*, _pk_*, ajs_*...).',
  },
  marketing: {
    title: 'Marketing',
    body: 'Advertising and cross-site tracking. Blocked outright when the browser sends Global Privacy Control.',
  },
};

export function ConsentPage() {
  const consent = useConsent();
  const log = useConsentLog();

  return (
    <>
      <div className="page-head">
        <h1>Consent</h1>
        <p className="muted">
          Consent is enforced where cookies get written: a refused category can&apos;t be written,
          and revoking one deletes its cookies, including ones dropped by third-party scripts.
        </p>
      </div>

      <div className="grid-2">
        <Card
          title="Your choices"
          actions={
            consent.status === 'decided' ? (
              <Badge tone="success">Decided</Badge>
            ) : (
              <Badge tone="warn">Not decided yet</Badge>
            )
          }
        >
          <div className="switches">
            <Switch
              label="Essential"
              description="Needed for the site to work, including the consent record itself. Always on."
              checked
              disabled
              onChange={() => undefined}
            />
            {(Object.keys(CATEGORY_COPY) as OptionalCategory[]).map((category) => {
              const locked = consent.locked.includes(category);
              return (
                <Switch
                  key={category}
                  label={
                    <>
                      {CATEGORY_COPY[category].title}
                      {locked && (
                        <>
                          {' '}
                          <Badge tone="success" title="Your browser sends Global Privacy Control">
                            blocked by GPC
                          </Badge>
                        </>
                      )}
                    </>
                  }
                  description={CATEGORY_COPY[category].body}
                  checked={consent.categories[category]}
                  disabled={locked}
                  onChange={(on) => {
                    consent.setConsent({ [category]: on }, 'settings');
                  }}
                />
              );
            })}
          </div>
          <div className="row wrap consent-actions">
            <button
              className="btn"
              onClick={() => {
                consent.rejectAll('settings');
              }}
            >
              Reject all
            </button>
            <button
              className="btn"
              onClick={() => {
                consent.acceptAll('settings');
              }}
            >
              Accept all
            </button>
            <button className="btn btn-ghost" onClick={consent.resetConsent}>
              <RotateCcw size={15} aria-hidden /> Forget my decision
            </button>
          </div>
        </Card>

        <Card
          title="Consent record"
          description="Stored in a first-party cookie, so your server can read it and show when consent was given."
        >
          <dl className="props">
            <dt>Status</dt>
            <dd>{consent.status}</dd>
            <dt>Policy version</dt>
            <dd>
              <code>{consent.version}</code>
            </dd>
            <dt>Decided</dt>
            <dd>{consent.updatedAt ? formatDate(consent.updatedAt) : 'not yet'}</dd>
            <dt>Expires</dt>
            <dd>
              {consent.expiresAt
                ? `${formatDate(consent.expiresAt)} (${formatRelative(consent.expiresAt)}, then we ask again)`
                : '-'}
            </dd>
            <dt>Source</dt>
            <dd>{consent.source ?? '-'}</dd>
            <dt>Global Privacy Control</dt>
            <dd>{consent.gpc ? 'Detected and honored' : 'Not sent by this browser'}</dd>
          </dl>
        </Card>

        <Card
          title="Consent-gated content"
          description="<ConsentGate> renders its children only after consent for that category."
        >
          <ConsentGate
            category="analytics"
            fallback={
              <div className="gate gate-off">
                <p>The analytics widget would load here.</p>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    consent.setConsent({ analytics: true }, 'inline');
                  }}
                >
                  Allow analytics
                </button>
              </div>
            }
          >
            <div className="gate gate-on">
              <ChartColumn size={18} aria-hidden /> Analytics consented. A real app would inject its
              script here.
            </div>
          </ConsentGate>
          <CodeBlock
            code={`<ConsentGate category="analytics" fallback={<Placeholder />}>
  <AnalyticsScript />
</ConsentGate>`}
          />
        </Card>

        <Card
          title="Google Consent Mode v2"
          description="connectGoogleConsentMode() sends the denied default, the stored decision on every page load, and later changes."
        >
          <CodeBlock
            label="live payload"
            code={JSON.stringify(toGoogleConsentMode(consent), null, 2)}
          />
          <CodeBlock
            code={`const manager = createCookieManager({ consent: { version: '2026-11' } });
connectGoogleConsentMode(manager); // once, before the Google tag loads

<CookieProvider manager={manager}>`}
          />
          {log.length > 0 && (
            <>
              <h3 className="subhead">onChange events</h3>
              <ol className="log">
                {log.map((e) => (
                  <li key={e.id}>
                    <time>{new Date(e.at).toLocaleTimeString()}</time>{' '}
                    <code>{e.source ?? 'reset'}</code>{' '}
                    {(['functional', 'analytics', 'marketing'] as const).map((c) => (
                      <Badge key={c} tone={e.categories[c] ? 'success' : 'neutral'}>
                        {c}
                      </Badge>
                    ))}
                  </li>
                ))}
              </ol>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
