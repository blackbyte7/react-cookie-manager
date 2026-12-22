import {
  type CookieManager,
  useConsent,
  useCookie,
  useCookieManager,
  useEncryptedCookie,
  type WriteResult,
} from '@blackbyte7/react-cookie-manager';
import { ExternalLink, KeyRound, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import { useId, useState, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { Badge, Card, CodeBlock, Segmented } from '../components/ui';
import { useViolationLog } from '../lib/consentLog';
import { CATEGORY_LABEL } from '../lib/categories';
import { useToast } from '../lib/toast';

export function PlaygroundPage() {
  return (
    <>
      <div className="page-head">
        <h1>Playground</h1>
        <p className="muted">
          Try what makes this more than a wrapper around document.cookie. Everything here runs
          against your real cookie jar.
        </p>
      </div>
      <div className="grid-2">
        <VerificationCard />
        <GuardCard />
        <SyncCard />
        <TypedCookieCard />
        <EncryptedCard />
      </div>
    </>
  );
}

// -------------------------------------------------------------------------------------------------

interface Attempt {
  label: string;
  code: string;
  run: (m: CookieManager) => WriteResult;
}

const ATTEMPTS: Attempt[] = [
  {
    label: 'Attribute injection',
    code: `set('x=1; Domain=evil.example', 'v')`,
    run: (m) => m.set('x=1; Domain=evil.example', 'v'),
  },
  {
    label: 'HttpOnly from JavaScript',
    code: `set('session', 'abc', { httpOnly: true })`,
    run: (m) => m.set('session', 'abc', { httpOnly: true } as never),
  },
  {
    label: 'SameSite=None without Secure',
    code: `set('widget', '1', { sameSite: 'None', secure: false })`,
    run: (m) => m.set('widget', '1', { sameSite: 'None', secure: false }),
  },
  {
    label: '__Host- prefix with a Domain',
    code: `set('__Host-id', '1', { domain: location.hostname })`,
    run: (m) => m.set('__Host-id', '1', { domain: location.hostname }),
  },
  {
    label: '5 KB value',
    code: `set('blob', 'x'.repeat(5000))`,
    run: (m) => m.set('blob', 'x'.repeat(5000)),
  },
  {
    label: 'Marketing cookie, no consent',
    code: `set('_fbp', 'fb.1', { category: 'marketing' })`,
    run: (m) => m.set('_fbp', 'fb.1', { category: 'marketing' }),
  },
  {
    label: 'A valid __Host- cookie',
    code: `set('__Host-demo', 'ok', { secure: true, sameSite: 'Strict' })`,
    run: (m) => m.set('__Host-demo', 'ok', { secure: true, sameSite: 'Strict' }),
  },
];

function VerificationCard() {
  const manager = useCookieManager();
  const [results, setResults] = useState<Record<number, WriteResult>>({});
  return (
    <Card
      title="Verified writes"
      description="Browsers drop invalid cookies without an error. Here every write is validated first and read back afterwards, so you get a typed reason instead of silence."
      className="span-2"
    >
      <ul className="attempts">
        {ATTEMPTS.map((attempt, i) => {
          const result = results[i];
          return (
            <li key={attempt.label}>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setResults((r) => ({ ...r, [i]: attempt.run(manager) }));
                }}
              >
                <Play size={14} aria-hidden /> Run
              </button>
              <div className="attempt-body">
                <strong>{attempt.label}</strong>
                <code className="attempt-code">{attempt.code}</code>
              </div>
              <output className="attempt-result" aria-live="polite">
                {result &&
                  (result.ok ? (
                    <Badge tone="success">stored and read back</Badge>
                  ) : (
                    <>
                      <Badge tone="danger">{result.reason}</Badge>
                      <span className="muted small">{result.message}</span>
                    </>
                  ))}
              </output>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// -------------------------------------------------------------------------------------------------

const TRACKERS = ['_ga', '_fbp', '_hjSessionUser_1', '_uetsid'];

function GuardCard() {
  const manager = useCookieManager();
  const consent = useConsent();
  const violations = useViolationLog();
  const [next, setNext] = useState(0);
  const tracker = TRACKERS[next % TRACKERS.length] ?? '_ga';
  return (
    <Card
      title={
        <>
          <ShieldAlert size={16} aria-hidden /> Consent guard
        </>
      }
      description="Scripts write to document.cookie behind your back. The guard notices, tells you which vendor it was, and deletes the cookie if the visitor refused that category."
    >
      <div className="stack">
        {consent.status === 'pending' && (
          <p className="hint hint-warn">
            You haven&apos;t decided yet, so the guard only reports. Choose &quot;Reject all&quot;
            to see it delete.
          </p>
        )}
        <div className="row wrap">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              // What a third-party script does: no manager, no consent check.
              document.cookie = `${tracker}=tracked; Path=/; Max-Age=600`;
              manager.refresh(); // instant feedback in browsers without the Cookie Store API
              setNext((n) => n + 1);
            }}
          >
            <Play size={14} aria-hidden /> Let a script set {tracker}
          </button>
        </div>
        {violations.length > 0 ? (
          <ol className="log" aria-label="Violations" aria-live="polite">
            {violations.map((v) => (
              <li key={v.id}>
                <code>{v.name}</code> <span className="muted">{v.vendor}</span>{' '}
                <Badge>{CATEGORY_LABEL[v.category]}</Badge>{' '}
                <Badge tone={v.removed ? 'success' : 'warn'}>
                  {v.removed ? 'deleted' : 'reported'}
                </Badge>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted small">
            Nothing caught yet. Each cookie name is reported once per page load.
          </p>
        )}
      </div>
    </Card>
  );
}

// -------------------------------------------------------------------------------------------------

const Prefs = z.object({
  density: z.enum(['comfortable', 'compact']),
  language: z.enum(['en', 'de', 'fr']),
  tips: z.boolean(),
});
type Prefs = z.infer<typeof Prefs>;
const DEFAULT_PREFS: Prefs = { density: 'comfortable', language: 'en', tips: true };

function TypedCookieCard() {
  const notify = useToast();
  const [invalid, setInvalid] = useState<string | null>(null);
  const [prefs, setPrefs, resetPrefs] = useCookie('functional_prefs', {
    schema: Prefs,
    defaultValue: DEFAULT_PREFS,
    category: 'functional',
    maxAge: 30 * 24 * 3600,
    onInvalid: (_raw, issues) => {
      setInvalid(issues.map((i) => i.message).join('; '));
    },
  });
  const raw = useRawCookie('functional_prefs');
  const update = (patch: Partial<Prefs>) => {
    setInvalid(null);
    const result = setPrefs((prev) => ({ ...prev, ...patch }));
    if (!result.ok) notify('error', 'Preferences not saved', result.message);
  };

  return (
    <Card
      title="Typed cookies"
      description="useCookie() with a Zod schema (any Standard Schema works). JSON in, a validated object out, and a bad value falls back to the default instead of crashing."
    >
      <div className="stack">
        <Segmented<Prefs['density']>
          label="Density"
          value={prefs.density}
          onChange={(density) => {
            update({ density });
          }}
          options={[
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'compact', label: 'Compact' },
          ]}
        />
        <Segmented<Prefs['language']>
          label="Language"
          value={prefs.language}
          onChange={(language) => {
            update({ language });
          }}
          options={[
            { value: 'en', label: 'EN' },
            { value: 'de', label: 'DE' },
            { value: 'fr', label: 'FR' },
          ]}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={prefs.tips}
            onChange={(e) => {
              update({ tips: e.target.checked });
            }}
          />
          Show tips
        </label>
        <CodeBlock label="parsed value" code={JSON.stringify(prefs, null, 2)} />
        <CodeBlock
          label="raw cookie"
          code={raw ?? '(not set: functional consent needed to save)'}
        />
        {invalid && (
          <p className="hint hint-warn">Stored value rejected by the schema: {invalid}</p>
        )}
        <div className="row">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              document.cookie = `functional_prefs=${encodeURIComponent('{"density":"huge"}')}; Path=/; SameSite=Lax`;
              notify('info', 'Wrote an invalid value directly to document.cookie');
            }}
          >
            Corrupt it
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              resetPrefs();
              setInvalid(null);
            }}
          >
            Reset
          </button>
        </div>
      </div>
    </Card>
  );
}

// -------------------------------------------------------------------------------------------------

function EncryptedCard() {
  const notify = useToast();
  const [note, setNote, removeNote, status] = useEncryptedCookie('vault_note');
  const [draft, setDraft] = useState('');
  const raw = useRawCookie('vault_note');
  const inputId = useId();
  return (
    <Card
      title={
        <>
          <KeyRound size={16} aria-hidden /> Encrypted at rest
        </>
      }
      description="AES-GCM 256 through Web Crypto. The key is a non-extractable CryptoKey in IndexedDB: page scripts can use it, but nobody can read it out, and the server only ever sees ciphertext."
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void setNote(draft).then((result) => {
            if (result.ok) setDraft('');
            else notify('error', 'Not saved', result.message);
          });
        }}
      >
        <div className="field">
          <label htmlFor={inputId}>Secret note</label>
          <div className="row">
            <input
              id={inputId}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              placeholder="Type something private"
            />
            <button className="btn btn-primary" type="submit" disabled={!draft}>
              Encrypt
            </button>
          </div>
        </div>
        <CodeBlock
          label="what your app reads"
          code={
            status.pending
              ? 'decrypting…'
              : status.error
                ? 'cannot decrypt (different device key)'
                : (note ?? '(empty)')
          }
        />
        <CodeBlock label="what the cookie jar and the server see" code={raw ?? '(empty)'} />
        {note !== undefined && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={removeNote}>
            Delete note
          </button>
        )}
        <p className="muted small">
          Not a defence against XSS: injected code can call decrypt too. It protects copied cookie
          jars, logs and servers that shouldn&apos;t see the value.
        </p>
      </form>
    </Card>
  );
}

// -------------------------------------------------------------------------------------------------

function SyncCard() {
  const manager = useCookieManager();
  const [flash] = useCookie('server_flash');
  const [csrf, setCsrf] = useState<string>();
  return (
    <Card
      title={
        <>
          <RefreshCw size={16} aria-hidden /> Live sync
        </>
      }
      description="Cookies set by the server (Set-Cookie), other tabs or third-party scripts show up without a reload: Cookie Store API change events, BroadcastChannel between tabs, and a check on focus."
    >
      <div className="stack">
        <div className="row wrap">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              // Bypasses the manager on purpose, like a Set-Cookie response would.
              document.cookie = `server_flash=${encodeURIComponent(`Saved at ${new Date().toLocaleTimeString()}`)}; Path=/; Max-Age=120`;
              if (!('cookieStore' in globalThis)) manager.refresh();
            }}
          >
            Simulate a server Set-Cookie
          </button>
          <a
            className="btn btn-ghost btn-sm"
            href={window.location.href}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={14} aria-hidden /> Open a second tab
          </a>
        </div>
        <CodeBlock label="useCookie('server_flash')" code={flash ?? '(not set)'} />
        <hr />
        <p className="muted small">
          CSRF helper: a random token in a <code>__Host-</code> cookie (on HTTPS), for the
          double-submit pattern. Your server still has to compare it with a header.
        </p>
        <div className="row">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setCsrf(manager.generateCsrfToken() ?? 'write failed');
            }}
          >
            Generate CSRF token
          </button>
        </div>
        {csrf && <CodeBlock label="token" code={csrf} />}
      </div>
    </Card>
  );
}

/** The undecoded jar value, to show what is actually stored. */
function useRawCookie(name: string): string | undefined {
  const manager = useCookieManager();
  return useSyncExternalStore(manager.subscribe, () => {
    const match = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(document.cookie);
    return match?.[1];
  });
}
