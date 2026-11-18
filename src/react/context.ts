import { createContext, useContext } from 'react';
import type { CookieManager } from '../core/manager';

export const CookieManagerContext = createContext<CookieManager | null>(null);
CookieManagerContext.displayName = 'CookieManagerContext';

/** The stable manager instance from the nearest `<CookieProvider>`. */
export function useCookieManager(): CookieManager {
  const manager = useContext(CookieManagerContext);
  if (!manager) {
    throw new Error('useCookieManager/useCookies/useCookie must be used inside <CookieProvider>.');
  }
  return manager;
}
