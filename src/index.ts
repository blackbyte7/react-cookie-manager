export { COOKIE_CATEGORIES } from './core/types';
export type {
  BudgetReport,
  ConsentInput,
  ConsentState,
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
  COOKIE_MAX_BYTES,
  DEFAULT_HEADER_BUDGET,
  KNOWN_COOKIE_PATTERNS,
  MAX_COOKIE_LIFETIME_SECONDS,
  parseCookieHeader,
  serializeCookie,
  validateCookie,
  type ValidationContext,
} from './core/cookie';
export {
  DEFAULT_CONSENT_COOKIE,
  toGoogleConsentMode,
  type ConsentOptions,
  type GoogleConsentMode,
} from './core/consent';
export { ENCRYPTED_PREFIX, type KeySource } from './core/crypto';
export type { Backend, RemoveAttributes } from './core/backends';
export {
  createCookieManager,
  CookieManagerError,
  type CookieManager,
  type CookieManagerOptions,
  type CookieManagerState,
} from './core/manager';
export { CookieProvider, type CookieProviderProps } from './react/CookieProvider';
export { ConsentGate, type ConsentGateProps } from './react/ConsentGate';
export { useCookieManager } from './react/context';
export {
  useConsent,
  useCookie,
  useCookieBudget,
  useCookieList,
  useCookies,
  useEncryptedCookie,
  type SetCookieValue,
  type UseCookieOptions,
} from './react/hooks';
export type { StandardSchemaV1, StandardSchemaResult } from './react/standard-schema';
