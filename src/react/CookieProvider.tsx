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
 * `consent.onChange`, `consent.onViolation`) always use the latest prop, so inline functions are fine.
 */
export function CookieProvider({ children, manager: external, ...options }: CookieProviderProps) {
  const [own, setOwn] = useState(() => (external ? undefined : createCookieManager(options)));
  let manager = external ?? own;
  if (!manager) {
    // The `manager` prop was taken away after mount.
    manager = createCookieManager(options);
    setOwn(manager);
  }

  const { onError } = options;
  const onConsentChange = options.consent?.onChange;
  const onViolation = options.consent?.onViolation;
  useEffect(() => {
    if (external) return;
    manager.setHandlers({ onError, onConsentChange, onViolation });
  }, [manager, external, onError, onConsentChange, onViolation]);

  useEffect(() => manager.connect(), [manager]);

  return <CookieManagerContext.Provider value={manager}>{children}</CookieManagerContext.Provider>;
}
