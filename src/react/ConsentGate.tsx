import type { ReactNode } from 'react';
import type { CookieCategory } from '../core/types';
import { useConsent } from './hooks';

export interface ConsentGateProps {
  category: CookieCategory;
  children: ReactNode;
  /** Shown while consent is missing, for example a click-to-load placeholder for an embed. */
  fallback?: ReactNode;
}

/**
 * Render children (analytics snippets, embeds, chat widgets...) only once their category is
 * consented. Revoking consent unmounts them, but a script that already ran stays loaded until the
 * page reloads.
 */
export function ConsentGate({ category, children, fallback = null }: ConsentGateProps) {
  const { categories } = useConsent();
  return <>{categories[category] ? children : fallback}</>;
}
