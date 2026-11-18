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
  const [session, setSession] = useState<Theme | undefined>();
  const theme: Theme = session ?? saved ?? 'system';

  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setTheme = (next: Theme): { persisted: boolean } => {
    setSession(next);
    if (next === 'system') {
      forget();
      return { persisted: true };
    }
    return { persisted: save(next).ok };
  };

  return { theme, setTheme };
}
