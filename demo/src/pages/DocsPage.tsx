import { ExternalLink } from 'lucide-react';
import { Card, CodeBlock } from '../components/ui';
import { REPO_URL } from '../lib/constants';

const QUICK_START = `import { CookieProvider, useCookie, useConsent } from '@blackbyte7/react-cookie-manager';

export function App() {
  return (
    <CookieProvider consent={{ version: '2026-11' }}>
      <ThemeToggle />
      <ConsentBanner />
    </CookieProvider>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useCookie('theme', { category: 'functional', maxAge: 31536000 });
  return (
    <button onClick={() => {
      const result = setTheme(theme === 'dark' ? 'light' : 'dark');
      if (!result.ok) console.info(result.reason); // e.g. 'no-consent'
    }}>
      {theme ?? 'system'}
    </button>
  );
}

function ConsentBanner() {
  const { hydrated, status, acceptAll, rejectAll } = useConsent();
  if (!hydrated || status === 'decided') return null;
  return (
    <div role="region" aria-label="Cookie consent">
      <button onClick={() => rejectAll()}>Reject all</button>
      <button onClick={() => acceptAll()}>Accept all</button>
    </div>
  );
}`;

const SSR = `// Next.js layout (a Server Component). Pass the request along, so HTML and hydration match.
// initialCookies is readable in the HTML: pick what the page needs, never session cookies.
<CookieProvider
  initialCookies={{ rcm_consent: (await cookies()).get('rcm_consent')?.value ?? '' }}
  consent={{ version: '2026-11', gpcSignal: (await headers()).get('sec-gpc') === '1' }}
>

// Server-only code imports from /core, which never loads React.
import { createCookieManager, serializeCookie } from '@blackbyte7/react-cookie-manager/core';

// Build Set-Cookie headers with the same serializer (HttpOnly is allowed here).
res.setHeader('Set-Cookie', serializeCookie('sid', token, { httpOnly: true, secure: true, sameSite: 'Lax' }));`;

const API: [string, string][] = [
  [
    'useCookie(name, options?)',
    'One cookie as state: [value, set, remove]. Supports JSON, Standard Schema, defaults, and per-hook attributes.',
  ],
  [
    'useEncryptedCookie(name, options?)',
    'The same, but AES-GCM encrypted at rest. The setter returns a Promise.',
  ],
  [
    'useCookies()',
    'All values plus every manager method (set, update, remove, setMany, batch, exportCookies...).',
  ],
  [
    'useConsent()',
    'status, hydrated, categories, gpc, locked, setConsent, acceptAll, rejectAll, resetConsent.',
  ],
  [
    'useCookieList()',
    'CookieInfo[] with category, bytes, duplicates, expiry, flags, managed/external, vendor.',
  ],
  [
    'useCookieBudget()',
    'Request-header size vs. budget, largest cookies, cookies near the 4 KB limit.',
  ],
  ['<ConsentGate category>', 'Renders children only once that category is consented.'],
  ['createCookieManager(options)', 'The framework-agnostic core. Works outside React and for SSR.'],
  ['validateCookie / serializeCookie / parseCookieHeader', 'Pure helpers, usable on the server.'],
  [
    'connectGoogleConsentMode(manager)',
    'Keeps Google Consent Mode v2 in step: default, stored decision, changes.',
  ],
];

export function DocsPage() {
  return (
    <>
      <div className="page-head">
        <h1>Docs</h1>
        <p className="muted">
          The short version. The{' '}
          <a href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">
            README <ExternalLink size={13} aria-hidden />
          </a>{' '}
          has the full reference.
        </p>
      </div>
      <div className="stack-lg">
        <Card title="Install">
          <CodeBlock code="npm install @blackbyte7/react-cookie-manager" />
          <p className="muted small">
            Requires React 18.3 or 19. No runtime dependencies. ESM only, tree-shakeable.
          </p>
        </Card>
        <Card title="Quick start">
          <CodeBlock code={QUICK_START} />
        </Card>
        <Card title="API at a glance">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Export</th>
                  <th scope="col">What it does</th>
                </tr>
              </thead>
              <tbody>
                {API.map(([sig, desc]) => (
                  <tr key={sig}>
                    <th scope="row">
                      <code>{sig}</code>
                    </th>
                    <td>{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Server rendering">
          <CodeBlock code={SSR} />
        </Card>
        <Card title="Every write returns a result">
          <CodeBlock
            code={`type WriteResult =
  | { ok: true; verified?: false } // false: stored for a path this page can't read
  | { ok: false; reason: WriteFailureReason; message: string };

// reasons: invalid-name · invalid-value · invalid-attribute · httponly-from-js
//          prefix-violation · samesite-none-requires-secure · partitioned-requires-secure
//          secure-requires-https · too-large · no-consent · rejected-by-browser
//          storage-error · encryption-unavailable · superseded`}
          />
        </Card>
      </div>
    </>
  );
}
