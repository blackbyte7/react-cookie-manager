import type { ReactNode } from 'react';
import type { CookieCategory } from '../core/types';
import { useConsent } from './hooks';

export interface ConsentGateProps {
  category: CookieCategory;
  children: ReactNode;
  /** Shown while consent is missing, for example a click-to-load placeholder for an embed. */
  fallback?: ReactNode;
}

/** Render children (analytics snippets, embeds, chat widgets...) only once their category is consented. */
export function ConsentGate({ category, children, fallback = null }: ConsentGateProps) {
  const { categories } = useConsent();
  return <>{categories[category] ? children : fallback}</>;
}
