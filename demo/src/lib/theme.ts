import { useCookie } from '@blackbyte7/react-cookie-manager';
import { useEffect, useState } from 'react';

export type Theme = 'system' | 'light' | 'dark';

/**
 * Dogfooding: the theme is a *functional* cookie, so it's only remembered once the visitor
 * consents to functional cookies. Without consent it still works for this visit (React state).
 */
export function useTheme() {
  const [saved, save, forget] = useCookie<Theme>('functional_theme', {
    category: 'functional',
    maxAge: 365 * 24 * 60 * 60,
    parse: (raw) => (raw === 'light' || raw === 'dark' ? raw : 'system'),
  });
  // Only set while the choice can't be saved. Otherwise the cookie decides, also from other tabs.
  const [session, setSession] = useState<Theme | undefined>();
  const theme: Theme = session ?? saved ?? 'system';

  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setTheme = (next: Theme): { persisted: boolean } => {
    const persisted = next === 'system' ? forget().ok : save(next).ok;
    setSession(persisted ? undefined : next);
    return { persisted };
  };

  return { theme, setTheme };
}
