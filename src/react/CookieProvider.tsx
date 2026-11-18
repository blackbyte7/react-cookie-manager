import { type ReactNode, useEffect, useState } from 'react';
import {
  type CookieManager,
  type CookieManagerOptions,
  createCookieManager,
} from '../core/manager';
import { CookieManagerContext } from './context';

export interface CookieProviderProps extends CookieManagerOptions {
  children?: ReactNode;
  /** Use an existing manager, for example one created outside React or shared with non-React code. */
  manager?: CookieManager;
}

/**
 * Provides a cookie manager to the tree. Options are read once on mount. Callbacks (`onError`,
 * `consent.onChange`) always use the latest prop, so inline functions are fine.
 */
export function CookieProvider({ children, manager: external, ...options }: CookieProviderProps) {
  const [manager] = useState(() => external ?? createCookieManager(options));

  const { onError } = options;
  const onConsentChange = options.consent?.onChange;
  useEffect(() => {
    if (external) return;
    manager.setHandlers({ onError, onConsentChange });
  }, [manager, external, onError, onConsentChange]);

  useEffect(() => manager.connect(), [manager]);

  return <CookieManagerContext.Provider value={manager}>{children}</CookieManagerContext.Provider>;
}
