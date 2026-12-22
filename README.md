# React Cookie Manager

[![CI](https://github.com/blackbyte7/react-cookie-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/blackbyte7/react-cookie-manager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Cookie management for React that enforces consent and checks every write. A write that the browser
would silently drop returns a reason instead of pretending it worked. Cookies set by your server or
another tab show up live, and you can see what your cookies cost on every request.

```bash
npm install @blackbyte7/react-cookie-manager
```

Requires React 18.3 or 19. No runtime dependencies, about 12 KB minified and gzipped, ESM only, fully
typed. Works with React Server Components.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/blackbyte7/react-cookie-manager/master/docs/images/inspector-dark.png">
  <img alt="The demo app: a cookie table with category, expiry and size per cookie. A cookie stored twice is flagged, and the request-header size is shown at the top." src="https://raw.githubusercontent.com/blackbyte7/react-cookie-manager/master/docs/images/inspector-light.png">
</picture>

_The demo app, built with the public hooks. The library itself is headless: it ships no UI or CSS, so
your banner looks like your product. [Run the demo](#development) to try everything on your own cookie jar._

[Why](#why-another-cookie-library) · [Quick start](#quick-start) · [Consent](#consent) ·
[Typed cookies](#typed-cookies) · [Encryption](#encrypted-cookies) · [Server rendering](#server-rendering) ·
[API](#api) · [Migrating from 1.x](#migrating-from-1x)

## Why another cookie library?

Most cookie hooks wrap `document.cookie` and stop there. This one covers the parts that go wrong in
production:

| Problem                                                                                                                                                              | What this library does                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Browsers **silently drop** invalid cookies: HttpOnly from JS, `SameSite=None` without `Secure`, broken `__Host-` rules, more than 4 KB, a domain the page can't set. | Each write is validated before it happens and **read back afterwards**. You get `{ ok: false, reason: 'prefix-violation', message }` instead of silence.                                                     |
| Consent banners that don't actually stop anything.                                                                                                                   | **Consent is enforced where cookies are written.** Writes in a category without consent are refused, and revoking consent deletes that category's cookies, including `_ga`, `_fbp` and other vendor cookies. |
| Third-party scripts that ignore your banner.                                                                                                                         | A **consent guard** notices cookies set behind your back, names the vendor, deletes them if the visitor refused, and calls `onViolation` so you can fix the script.                                          |
| Global Privacy Control is ignored.                                                                                                                                   | **GPC is honored** (California's CCPA regulations treat it as a valid opt-out), and marketing stays locked.                                                                                                  |
| No record of what the user agreed to.                                                                                                                                | A **consent record** with policy version, timestamp, expiry and source, stored in a first-party cookie your server can read. It asks again when the policy version changes.                                  |
| `431 Request Header Fields Too Large` in production, or a server reading the wrong one of two cookies with the same name.                                            | A **request-header budget** measured from the real cookie string: bytes sent per request, largest cookies, and **duplicates** hiding behind another path or domain.                                          |
| The UI misses cookies set by the server or another tab.                                                                                                              | **Live sync** through the Cookie Store API, BroadcastChannel and a check on focus.                                                                                                                           |
| `JSON.parse(cookie)` crashes on bad data.                                                                                                                            | **Typed cookies** validated by any [Standard Schema](https://standardschema.dev) library (Zod, Valibot, ArkType), with a safe fallback.                                                                      |
| "Encrypted cookies" whose key sits in `localStorage`.                                                                                                                | **AES-GCM with a non-extractable key** in IndexedDB, opt-in per cookie, with an [honest threat model](#encrypted-cookies).                                                                                   |

**When to use something else.** If you only read and write a few cookies, [js-cookie](https://github.com/js-cookie/js-cookie)
is much smaller. If you need a hosted consent platform (geo rules, IAB TCF, ready-made legal texts, a
consent database), use a CMP. This library sits in between: consent that is really enforced, in your
own UI, without a service. It's a tool, not legal advice.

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
  const { hydrated, status, acceptAll, rejectAll } = useConsent();
  if (!hydrated || status === 'decided') return null;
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

Browsers drop invalid cookies without an error. Here you get a typed reason instead:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/blackbyte7/react-cookie-manager/master/docs/images/verified-writes-dark.png">
  <img alt="Seven test writes with their results: six are refused with a reason such as prefix-violation or no-consent, one is stored and read back." src="https://raw.githubusercontent.com/blackbyte7/react-cookie-manager/master/docs/images/verified-writes-light.png">
</picture>

```ts
const result = set('session_hint', 'abc', { sameSite: 'None', secure: false });
// { ok: false, reason: 'samesite-none-requires-secure', message: 'SameSite=None cookies must also be Secure.' }
```

| Reason                                                         | Meaning                                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `invalid-name`                                                 | Not an RFC 6265 token (this also blocks attribute injection such as `"a=1; Domain=evil"`).  |
| `invalid-value` / `invalid-attribute`                          | Bad value, path, domain, expiry or SameSite.                                                |
| `httponly-from-js`                                             | HttpOnly cookies, and the `__Http-` / `__Host-Http-` prefixes, can only come from a server. |
| `prefix-violation`                                             | `__Host-` / `__Secure-` rules not met.                                                      |
| `samesite-none-requires-secure`, `partitioned-requires-secure` | Browser requirements.                                                                       |
| `secure-requires-https`                                        | Secure cookie from an insecure page.                                                        |
| `too-large`                                                    | Name plus encoded value is over 4096 bytes.                                                 |
| `no-consent`                                                   | Category not consented, or blocked by GPC.                                                  |
| `rejected-by-browser`                                          | Passed validation, but the read-back shows the browser didn't store it.                     |
| `storage-error`, `encryption-unavailable`                      | Storage threw, or Web Crypto or the key is unavailable or not enabled.                      |
| `superseded`                                                   | An encrypted write was overtaken by a newer write or delete of the same cookie.             |

A cookie for a path the current page can't read is accepted by the browser but can't be read back. That
returns `{ ok: true, verified: false }`.

You can check input up front, for example in a form, with `validate(name, value, options)`. It returns
the same errors plus warnings (lifetimes over 400 days, a broad `domain`, a path that excludes the
current page, a known tracker marked `essential`).

## Consent

```tsx
<CookieProvider
  consent={{
    version: '2026-11', // bump to ask everyone again
    maxAgeDays: 182, // ask again after about 6 months
    gpc: 'lock', // 'lock' | 'default' | 'ignore'
    onChange: (next) => saveProofOfConsent(next), // for example a POST to your server
    onViolation: ({ name, vendor, removed }) => report(name, vendor, removed),
  }}
>
```

- `useConsent()` returns `status` (`'pending' | 'decided'`), `hydrated`, `categories`, `gpc`, `locked`,
  `updatedAt`, `expiresAt`, `source`, plus `setConsent()`, `acceptAll()`, `rejectAll()` and
  `resetConsent()`. The setters return a `WriteResult`, so you know if the record couldn't be stored.
- `<ConsentGate category="analytics" fallback={<Placeholder />}>` renders its children only with consent.
  A script that already ran stays loaded after revoking, until the page reloads.
- You don't have to pass a `category` for cookies the library can classify. `set('_ga', ...)` needs
  analytics consent whether you say so or not.
- `purgeOnRevoke: false` turns all deleting off. `onViolation` still reports, once per cookie name.
  Until the visitor decides, the guard only reports.
- Cookies are categorized by what your app wrote, then by your own `categorize(name)`, then by the
  built-in vendor patterns (`KNOWN_COOKIE_PATTERNS`: Google Analytics/Ads, Meta, Hotjar, Clarity,
  Matomo, Segment, TikTok, LinkedIn...), then by `analytics_`/`marketing_`/... name prefixes. Unknown
  cookies are `unclassified` and are never purged.
- The record is stored in the `rcm_consent` cookie as compact JSON (`v`, `t`, `x`, `s`, `f`, `a`, `m`),
  so your server can read it.

### Consent guard

Third-party scripts write to `document.cookie` directly, past any consent check. The guard notices, names
the vendor, and deletes the cookie if the visitor refused that category:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/blackbyte7/react-cookie-manager/master/docs/images/consent-guard-dark.png">
  <img alt="The consent guard after three scripts ignored a refusal: cookies from Hotjar, Meta Pixel and Google Analytics were each identified and deleted." src="https://raw.githubusercontent.com/blackbyte7/react-cookie-manager/master/docs/images/consent-guard-light.png" width="594">
</picture>

It works on cookie names, so it recognizes known vendors, your own `categorize(name)` rules and
`analytics_`-style prefixes. It cleans up after a script, but doesn't stop the script from running or
sending data. Load scripts through `<ConsentGate>` for that.

### Google Consent Mode

Google forgets the consent state between page loads, so an `update` on change isn't enough: returning
visitors would stay denied. This sends the denied default, the stored decision, and every change:

```tsx
const manager = createCookieManager({ consent: { version: '2026-11' } });
connectGoogleConsentMode(manager); // once, before the Google tag loads

<CookieProvider manager={manager}>…</CookieProvider>;
```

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

setPrefs((prev) => ({ ...prev, tips: false })); // validated before it's written
```

`useCookie` only re-renders when _its_ cookie changes. Use `parse`/`serialize` for custom formats.
With a `defaultValue` the value is never `undefined`. Without `schema`, `json` or `parse`, a cookie is a
`string`, and the types say so.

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

If the same cookie is written or deleted again while encryption is still running, the newer call wins.
`onError` reports `key-not-persisted` when IndexedDB is unavailable and values won't survive a reload.

## Request-header budget

```ts
const { headerBytes, limit, percent, level, largest, nearLimit, duplicated } = useCookieBudget();
// level: 'ok' | 'warn' (75%+) | 'critical' (100%+), with limit 8192 by default (headerBudget prop)
```

The numbers cover the cookies JavaScript can see. HttpOnly cookies are sent too, but no script can
measure them.

## Server rendering

```tsx
// app/layout.tsx (Next.js). Pass the request along, so the HTML and hydration match.
import { cookies, headers } from 'next/headers';
import { CookieProvider } from '@blackbyte7/react-cookie-manager';

// Whatever you pass ends up readable in the HTML. List what the page needs, never session cookies.
const VISIBLE = ['rcm_consent', 'lang'];

export default async function RootLayout({ children }) {
  const all = (await cookies()).getAll();
  const gpc = (await headers()).get('sec-gpc') === '1';
  return (
    <html lang="en">
      <body>
        <CookieProvider
          initialCookies={Object.fromEntries(
            all.filter((c) => VISIBLE.includes(c.name)).map((c) => [c.name, c.value]),
          )}
          consent={{ version: '2026-11', gpcSignal: gpc }}
        >
          {children}
        </CookieProvider>
      </body>
    </html>
  );
}
```

Static pages have no request. Leave `initialCookies` out: the first render knows no cookies,
`hydrated` is `false`, and the real values follow right after hydration.

Server-only code (Server Components, route handlers, middleware) imports from `/core`, which never loads
React:

```ts
import { createCookieManager, serializeCookie } from '@blackbyte7/react-cookie-manager/core';

const { getConsent } = createCookieManager({
  initialCookies: request.headers.get('cookie') ?? '',
  consent: { version: '2026-11' },
});
if (getConsent().categories.analytics) {
  // render the analytics script
}

// Build Set-Cookie headers with the same serializer (HttpOnly is allowed here).
response.headers.append('Set-Cookie', serializeCookie('sid', id, { httpOnly: true, secure: true }));
```

## API

| Export                                                                        | Description                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<CookieProvider {...options}>`                                               | Creates a manager and starts live sync. Options: `consent`, `encryption`, `defaults`, `categorize`, `headerBudget`, `fallback` (`'localStorage' \| 'memory' \| false`), `sync`, `initialCookies`, `debug`, `onError`, `manager`.                                           |
| `useCookie(name, options?)`                                                   | `[value, set, remove]` for one cookie.                                                                                                                                                                                                                                     |
| `useEncryptedCookie(name, options?)`                                          | `[value, setAsync, remove, { pending, error }]`.                                                                                                                                                                                                                           |
| `useCookies()`                                                                | `cookies`, `names`, `count`, `ready`, `storage` and all methods: `get`, `has`, `set`, `update`, `remove`, `setMany`, `removeMany`, `clear`, `batch`, `setEncrypted`, `validate`, `getInfo`, `getBudget`, `exportCookies`, `importCookies`, `generateCsrfToken`, `refresh`. |
| `useConsent()`                                                                | Consent state and actions.                                                                                                                                                                                                                                                 |
| `useCookieList()`                                                             | `CookieInfo[]`: category, bytes, duplicates, expiry, path, flags, `managed`, `encrypted`, `vendor`.                                                                                                                                                                        |
| `useCookieBudget()`                                                           | `BudgetReport`.                                                                                                                                                                                                                                                            |
| `useCookieManager()`                                                          | The stable manager instance.                                                                                                                                                                                                                                               |
| `<ConsentGate category fallback?>`                                            | Renders children only with consent.                                                                                                                                                                                                                                        |
| `createCookieManager(options)`                                                | The framework-agnostic core (vanilla JS, other frameworks, SSR, tests). Also exported from `/core`, with all helpers below.                                                                                                                                                |
| `validateCookie`, `serializeCookie`, `parseCookieHeader`                      | Pure helpers.                                                                                                                                                                                                                                                              |
| `connectGoogleConsentMode(manager, options?)`, `toGoogleConsentMode(consent)` | Google Consent Mode v2: keep it in step, or just map the state.                                                                                                                                                                                                            |
| `categorizeCookie`, `KNOWN_COOKIE_PATTERNS`                                   | Vendor cookie classification.                                                                                                                                                                                                                                              |

`update()` keeps a cookie's path, domain, flags and **expiry**. `remove()` uses the attributes the cookie
was written with. For cookies it didn't write, it tries every path and parent domain the page can
reach. With `path` or `domain`,
`remove()` deletes only that copy. `batch(fn)` groups writes into one notification, reads inside it see
the writes made so far, and it's exception-safe.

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
| `scripts/`  | Bundle size, `'use client'` and server-safety checks for `dist/`              |
| `demo/`     | Vite + React 19 demo app (React Compiler enabled), imports the library source |

The library is built with [tsdown](https://tsdown.dev) to `dist/` (ESM + `.d.ts`), and the demo is built
with Vite to `dist-demo/`.

## License

[MIT](LICENSE) © 2025-2026 Alexander Schneider
