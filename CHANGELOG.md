# Changelog

## 2.0.0 (2026-11)

A full rewrite. See the README for the migration table.

### Added

- Framework-agnostic core (`createCookieManager`) with a thin React layer.
- Validation before each write and read-back afterwards. Writes return a typed `WriteResult` instead of a boolean.
- Consent enforcement on write, purge on revoke (including known vendor cookies), Global Privacy
  Control support, a versioned and expiring consent record in a first-party cookie, `onChange`
  callback, `toGoogleConsentMode()`, `<ConsentGate>`.
- Live sync through the Cookie Store API, BroadcastChannel, and a check on focus/visibility.
- Request-header budget (`getBudget`, `useCookieBudget`).
- Typed cookies with Standard Schema validation (`useCookie(name, { schema })`).
- Opt-in AES-GCM encryption with a non-extractable IndexedDB key (`setEncrypted`, `useEncryptedCookie`).
- `__Host-`/`__Secure-` prefix rules, Partitioned (CHIPS) support, the 400-day lifetime cap warning.
- Attribute memory: `update()` keeps path, domain, flags and expiry, and `remove()` uses the right path and domain.
- SSR support through `initialCookies` and a hydration-safe server snapshot. Pure `serializeCookie` /
  `parseCookieHeader` helpers for servers.

### Changed

- Migrated from Create React App to Vite 8, Vitest 5, TypeScript 6, ESLint 10 and tsdown. The package
  is ESM-only and published from `dist/` with generated types.
- Renamed to `@blackbyte7/react-cookie-manager` (the unscoped name is taken on npm).
- Licensed under MIT (previously closed-source).
- Encryption is opt-in. It used to be on by default, which made cookies unreadable for servers.
- Default `path=/` and `SameSite=Lax`. `Secure` is on by default over HTTPS.

### Removed

- `crypto-js` and `web-vitals` dependencies. There are now zero runtime dependencies.
- `startBatch`/`endBatch` (use `batch`), `initTimeout`, `environment`, `getAllCookies`,
  `cookieValues`, `cookieEntries`, `hasCookieValue`, and the fake 4 MB size limit.

### Fixed

- Cookie attribute injection through unvalidated names and attributes.
- `httpOnly: true` reporting success while the browser dropped the cookie.
- Edits turning persistent cookies into session cookies.
- Deletes failing for cookies with a non-default path.
- Every consumer re-rendering on any cookie change.
- Batch mode getting stuck after an exception.
