import type { CookieCategory } from '@blackbyte7/react-cookie-manager';

export const CATEGORY_LABEL: Record<CookieCategory | 'unclassified', string> = {
  essential: 'Essential',
  functional: 'Functional',
  analytics: 'Analytics',
  marketing: 'Marketing',
  unclassified: 'Unclassified',
};
