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
  const { status, acceptAll, rejectAll } = useConsent();
  if (status === 'decided') return null;
  return (
    <div role="region" aria-label="Cookie consent">
      <button onClick={() => rejectAll()}>Reject all</button>
      <button onClick={() => acceptAll()}>Accept all</button>
    </div>
  );
}`;

const SSR = `// Server (Next.js, Remix, Express...): render with the request's cookies.
const manager = createCookieManager({ initialCookies: request.headers.get('cookie') ?? '' });
renderToString(<CookieProvider manager={manager}><App /></CookieProvider>);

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
    'status, categories, gpc, locked, setConsent, acceptAll, rejectAll, resetConsent.',
  ],
  [
    'useCookieList()',
    'CookieInfo[] with category, bytes, expiry, flags, managed/external, vendor.',
  ],
  [
    'useCookieBudget()',
    'Request-header size vs. budget, largest cookies, cookies near the 4 KB limit.',
  ],
  ['<ConsentGate category>', 'Renders children only once that category is consented.'],
  ['createCookieManager(options)', 'The framework-agnostic core. Works outside React and for SSR.'],
  ['validateCookie / serializeCookie / parseCookieHeader', 'Pure helpers, usable on the server.'],
  ['toGoogleConsentMode(consent)', 'Maps consent to Google Consent Mode v2 parameters.'],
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
  | { ok: true }
  | { ok: false; reason: WriteFailureReason; message: string };

// reasons: invalid-name · invalid-value · invalid-attribute · httponly-from-js
//          prefix-violation · samesite-none-requires-secure · partitioned-requires-secure
//          secure-requires-https · too-large · no-consent · rejected-by-browser
//          storage-error · encryption-unavailable`}
          />
        </Card>
      </div>
    </>
  );
}
