/**
 * The framework-agnostic half of the library. It never imports React, so it's safe in React Server
 * Components, route handlers, middleware, workers and other frameworks.
 */
export { COOKIE_CATEGORIES } from './core/types';
export type {
  BudgetReport,
  ConsentInput,
  ConsentState,
  ConsentViolation,
  CookieCategory,
  CookieInfo,
  CookieOptions,
  OptionalCategory,
  SameSite,
  SerializeOptions,
  StorageMechanism,
  ValidationIssue,
  WriteFailureReason,
  WriteResult,
} from './core/types';
export {
  byteLength,
  categorizeCookie,
  type CookieJar,
  COOKIE_MAX_BYTES,
  DEFAULT_HEADER_BUDGET,
  KNOWN_COOKIE_PATTERNS,
  MAX_COOKIE_LIFETIME_SECONDS,
  parseCookieHeader,
  serializeCookie,
  validateCookie,
  type ValidationContext,
} from './core/cookie';
export { DEFAULT_CONSENT_COOKIE, type ConsentOptions } from './core/consent';
export {
  connectGoogleConsentMode,
  toGoogleConsentMode,
  type GoogleConsentMode,
  type GoogleConsentOptions,
  type Gtag,
} from './core/google-consent';
export { ENCRYPTED_PREFIX, type KeySource } from './core/crypto';
export type { Backend, RemoveAttributes } from './core/backends';
export {
  createCookieManager,
  CookieManagerError,
  type CookieManager,
  type CookieManagerOptions,
  type CookieManagerState,
  type ManagerHandlers,
} from './core/manager';
