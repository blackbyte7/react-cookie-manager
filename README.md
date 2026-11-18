# React Cookie Manager

Cookie management for React that enforces consent and checks every write. A write that the browser
would silently drop returns a reason instead of pretending it worked. Cookies set by your server or
another tab show up live, and you can see what your cookies cost on every request.

```bash
npm install @blackbyte7/react-cookie-manager
```

Requires React 18.3 or 19. No runtime dependencies, ESM only, tree-shakeable, fully typed.

## Why another cookie library?

Most cookie hooks wrap `document.cookie` and stop there. This one covers the parts that go wrong in
production:

| Problem                                                                                                                                                              | What this library does                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Browsers **silently drop** invalid cookies: HttpOnly from JS, `SameSite=None` without `Secure`, broken `__Host-` rules, more than 4 KB, a domain the page can't set. | Each write is validated before it happens and **read back afterwards**. You get `{ ok: false, reason: 'prefix-violation', message }` instead of silence.                                                     |
| Consent banners that don't actually stop anything.                                                                                                                   | **Consent is enforced where cookies are written.** Writes in a category without consent are refused, and revoking consent deletes that category's cookies, including `_ga`, `_fbp` and other vendor cookies. |
| Global Privacy Control is ignored.                                                                                                                                   | **GPC is honored** (California's CCPA regulations treat it as a valid opt-out), and marketing stays locked.                                                                                                  |
| No record of what the user agreed to.                                                                                                                                | A **consent record** with policy version, timestamp, expiry and source, stored in a first-party cookie your server can read. It asks again when the policy version changes.                                  |
| `431 Request Header Fields Too Large` in production.                                                                                                                 | A **request-header budget**: bytes sent per request, largest cookies, and cookies near the per-cookie limit.                                                                                                 |
| The UI misses cookies set by the server or another tab.                                                                                                              | **Live sync** through the Cookie Store API, BroadcastChannel and a check on focus.                                                                                                                           |
| `JSON.parse(cookie)` crashes on bad data.                                                                                                                            | **Typed cookies** validated by any [Standard Schema](https://standardschema.dev) library (Zod, Valibot, ArkType), with a safe fallback.                                                                      |
| "Encrypted cookies" whose key sits in `localStorage`.                                                                                                                | **AES-GCM with a non-extractable key** in IndexedDB, opt-in per cookie, with an [honest threat model](#encrypted-cookies).                                                                                   |

## Quick start

```tsx
import { CookieProvider, useCookie, useConsent } from '@blackbyte7/react-cookie-manager';

export function App() {
  return (
    <CookieProvider consent={{ version: '2026-11' }}>
      <LanguagePicker />
      <ConsentBanner />
    </CookieProvider>
  );
}

function LanguagePicker() {
  const [lang, setLang] = useCookie('lang', {
    category: 'functional',
    maxAge: 60 * 60 * 24 * 365,
    defaultValue: 'en',
  });
  return (
    <select
      value={lang}
      onChange={(e) => {
        const result = setLang(e.target.value);
        if (!result.ok) console.info(result.reason); // 'no-consent' until functional is allowed
      }}
    >
      <option value="en">English</option>
      <option value="de">Deutsch</option>
    </select>
  );
}

function ConsentBanner() {
  const { status, acceptAll, rejectAll } = useConsent();
  if (status === 'decided') return null;
  return (
    <div role="region" aria-label="Cookie consent">
      <p>We use functional cookies to remember your language.</p>
      <button onClick={() => rejectAll()}>Reject all</button>
      <button onClick={() => acceptAll()}>Accept all</button>
    </div>
  );
}
```

## Every write returns a result

```ts
const result = set('session_hint', 'abc', { sameSite: 'None', secure: false });
// { ok: false, reason: 'samesite-none-requires-secure', message: 'SameSite=None cookies must also be Secure.' }
```

| Reason                                                         | Meaning                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `invalid-name`                                                 | Not an RFC 6265 token (this also blocks attribute injection such as `"a=1; Domain=evil"`). |
| `invalid-value` / `invalid-attribute`                          | Bad value, path, domain, expiry or SameSite.                                               |
| `httponly-from-js`                                             | HttpOnly cookies can only come from a server.                                              |
| `prefix-violation`                                             | `__Host-` / `__Secure-` rules not met.                                                     |
| `samesite-none-requires-secure`, `partitioned-requires-secure` | Browser requirements.                                                                      |
| `secure-requires-https`                                        | Secure cookie from an insecure page.                                                       |
| `too-large`                                                    | Over 4096 bytes once encoded.                                                              |
| `no-consent`                                                   | Category not consented, or blocked by GPC.                                                 |
| `rejected-by-browser`                                          | Passed validation, but the read-back shows the browser didn't store it.                    |
| `storage-error`, `encryption-unavailable`                      | Storage threw, or Web Crypto is unavailable or not enabled.                                |

You can check input up front, for example in a form, with `validate(name, value, options)`. It returns
the same errors plus warnings (lifetimes over 400 days, a broad `domain`, a path that excludes the
current page).

## Consent

```tsx
<CookieProvider
  consent={{
    version: '2026-11', // bump to ask everyone again
    maxAgeDays: 182, // ask again after about 6 months
    gpc: 'lock', // 'lock' | 'default' | 'ignore'
    onChange: (next) => gtag('consent', 'update', toGoogleConsentMode(next)),
  }}
>
```

- `useConsent()` returns `status` (`'pending' | 'decided'`), `categories`, `gpc`, `locked`,
  `updatedAt`, `expiresAt`, `source`, plus `setConsent()`, `acceptAll()`, `rejectAll()` and
  `resetConsent()`.
- `<ConsentGate category="analytics" fallback={<Placeholder />}>` renders its children only with consent.
- Cookies are categorized by what your app wrote, then by your own `categorize(name)`, then by the
  built-in vendor patterns (`KNOWN_COOKIE_PATTERNS`: Google Analytics/Ads, Meta, Hotjar, Clarity,
  Matomo, Segment, TikTok, LinkedIn...), then by `analytics_`/`marketing_`/... name prefixes. Unknown
  cookies are `unclassified` and are never purged.
- The record is stored in the `rcm_consent` cookie as compact JSON (`v`, `t`, `x`, `s`, `f`, `a`, `m`),
  so your server can read it.

## Typed cookies

```tsx
import { z } from 'zod';

const Prefs = z.object({ density: z.enum(['comfortable', 'compact']), tips: z.boolean() });

const [prefs, setPrefs] = useCookie('prefs', {
  schema: Prefs, // any Standard Schema
  defaultValue: { density: 'comfortable', tips: true },
  category: 'functional',
  onInvalid: (raw, issues) => report(issues),
});

setPrefs((prev) => ({ ...prev!, tips: false })); // validated before it's written
```

`useCookie` only re-renders when _its_ cookie changes. Use `parse`/`serialize` for custom formats.

## Encrypted cookies

```tsx
<CookieProvider encryption>…</CookieProvider>;

const [token, setToken, removeToken, { pending, error }] = useEncryptedCookie('vault');
await setToken('secret'); // stored as rcm1.<base64url(iv | ciphertext | tag)>
```

- AES-GCM 256 through Web Crypto. A fresh IV for every write. The cookie name is bound as additional
  authenticated data, so ciphertext can't be moved to another cookie, and tampered values fail to decrypt.
- The key is a **non-extractable** `CryptoKey` kept in IndexedDB. Page scripts can use it, but no script
  can read it out. You can bring your own key with `encryption={{ key }}`.
- **Threat model:** this protects values from copied cookie jars, request logs, proxies and servers that
  shouldn't see them. It **does not** protect against XSS, because injected code can call decrypt too.
  Encrypted cookies are for client-only state. Your server can't read them.

## Request-header budget

```ts
const { headerBytes, limit, percent, level, largest, nearLimit } = useCookieBudget();
// level: 'ok' | 'warn' (75%+) | 'critical' (100%+), with limit 8192 by default (headerBudget prop)
```

## Server rendering

```tsx
// Render with the request's cookies.
const manager = createCookieManager({ initialCookies: request.headers.get('cookie') ?? '' });
const html = renderToString(
  <CookieProvider manager={manager}>
    <App />
  </CookieProvider>,
);

// Build Set-Cookie headers with the same serializer (HttpOnly is allowed here).
res.setHeader('Set-Cookie', serializeCookie('sid', id, { httpOnly: true, secure: true }));
```

On the client, pass the same `initialCookies` to `<CookieProvider>` to hydrate without mismatches.

## API

| Export                                                   | Description                                                                                                                                                                                                                                                                |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<CookieProvider {...options}>`                          | Creates a manager and starts live sync. Options: `consent`, `encryption`, `defaults`, `categorize`, `headerBudget`, `fallback` (`'localStorage' \| 'memory' \| false`), `sync`, `initialCookies`, `debug`, `onError`, `manager`.                                           |
| `useCookie(name, options?)`                              | `[value, set, remove]` for one cookie.                                                                                                                                                                                                                                     |
| `useEncryptedCookie(name, options?)`                     | `[value, setAsync, remove, { pending, error }]`.                                                                                                                                                                                                                           |
| `useCookies()`                                           | `cookies`, `names`, `count`, `ready`, `storage` and all methods: `get`, `has`, `set`, `update`, `remove`, `setMany`, `removeMany`, `clear`, `batch`, `setEncrypted`, `validate`, `getInfo`, `getBudget`, `exportCookies`, `importCookies`, `generateCsrfToken`, `refresh`. |
| `useConsent()`                                           | Consent state and actions.                                                                                                                                                                                                                                                 |
| `useCookieList()`                                        | `CookieInfo[]`: category, bytes, expiry, path, flags, `managed`, `encrypted`, `vendor`.                                                                                                                                                                                    |
| `useCookieBudget()`                                      | `BudgetReport`.                                                                                                                                                                                                                                                            |
| `useCookieManager()`                                     | The stable manager instance.                                                                                                                                                                                                                                               |
| `<ConsentGate category fallback?>`                       | Renders children only with consent.                                                                                                                                                                                                                                        |
| `createCookieManager(options)`                           | The framework-agnostic core (vanilla JS, other frameworks, SSR, tests).                                                                                                                                                                                                    |
| `validateCookie`, `serializeCookie`, `parseCookieHeader` | Pure helpers.                                                                                                                                                                                                                                                              |
| `toGoogleConsentMode(consent)`                           | Google Consent Mode v2 mapping.                                                                                                                                                                                                                                            |
| `categorizeCookie`, `KNOWN_COOKIE_PATTERNS`              | Vendor cookie classification.                                                                                                                                                                                                                                              |

`update()` keeps a cookie's path, domain, flags and **expiry**. `remove()` uses the attributes the cookie
was written with. For cookies it didn't write, it tries every path and parent domain the page can
reach. `batch(fn)` groups writes into one notification and is exception-safe.

## Storage fallback

When cookies are disabled, the manager falls back to `localStorage` (with expiry), then to memory.
`storage` tells you which one is in use. Consent and the API work the same either way.

## Browser support

All evergreen browsers. Cookie Store API sync works in Chromium, Safari 18.4+ and Firefox 140+. Older
browsers sync through BroadcastChannel and a check on focus. Encryption needs a secure context (HTTPS
or localhost).

## Migrating from 1.x

| 1.x                                                         | 2.x                                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------- |
| `getCookie` / `setCookie` / `deleteCookie`                  | `get` / `set` / `remove` (they return a `WriteResult`, not a boolean) |
| `startBatch()` … `endBatch()`                               | `batch(() => { … })`                                                  |
| `setConsentForCategory(cat, bool)`                          | `setConsent({ [cat]: bool })`                                         |
| `enableEncryption` (on by default)                          | Opt-in `encryption` prop plus `setEncrypted` / `useEncryptedCookie`   |
| `getAllCookies()`, `cookieValues`, `cookieEntries`          | `cookies`, `Object.values(cookies)`, `Object.entries(cookies)`        |
| `getCookieSizeStatus()` (against a non-existent 4 MB limit) | `getBudget()` / `useCookieBudget()` (request-header budget)           |
| `serializeCookies` / `deserializeCookies`                   | `exportCookies` / `importCookies` (still accepts the 1.x JSON format) |
| `generateCSRFToken()`                                       | `generateCsrfToken()` (uses a `__Host-` cookie on HTTPS)              |
| `httpOnly: true`                                            | Rejected with `httponly-from-js`. Set HttpOnly cookies on the server. |

Values encrypted with 1.x (CryptoJS) can't be decrypted by 2.x. They show up as plain cookies, so
re-write them.

## Development

```bash
npm install
npm run dev          # demo app at http://localhost:5173 (Vite 8)
npm test             # Vitest 5 in watch mode
npm run verify       # typecheck + lint + format check + tests + library and demo build + package checks
```

| Path        | Contents                                                                      |
| ----------- | ----------------------------------------------------------------------------- |
| `src/core`  | Framework-agnostic manager, validation, consent, crypto, storage backends     |
| `src/react` | Provider, hooks, `<ConsentGate>`                                              |
| `demo/`     | Vite + React 19 demo app (React Compiler enabled), imports the library source |

The library is built with [tsdown](https://tsdown.dev) to `dist/` (ESM + `.d.ts`), and the demo is built
with Vite to `dist-demo/`.

## License

Copyright (c) 2025-2026 Alexander Schneider. All rights reserved. This software is closed-source and not
available for distribution or modification without express written permission.
