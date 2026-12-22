'use client';

export * from './core';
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
  type CookieCodec,
  type SetCookieValue,
  type UseCookieOptions,
} from './react/hooks';
export type { StandardSchemaV1, StandardSchemaResult } from './react/standard-schema';
