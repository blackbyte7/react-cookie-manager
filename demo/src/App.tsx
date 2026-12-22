import { CookieProvider } from '@blackbyte7/react-cookie-manager';
import {
  BookOpen,
  Cookie,
  FlaskConical,
  LayoutDashboard,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { ConsentBanner } from './components/ConsentBanner';
import { Segmented } from './components/ui';
import { logConsent, logViolation } from './lib/consentLog';
import { CONSENT_VERSION, REPO_URL } from './lib/constants';
import { href, type Route, useRoute } from './lib/router';
import { type Theme, useTheme } from './lib/theme';
import { ToastProvider } from './components/ToastProvider';
import { useToast } from './lib/toast';
import { ConsentPage } from './pages/ConsentPage';
import { DocsPage } from './pages/DocsPage';
import { InspectorPage } from './pages/InspectorPage';
import { PlaygroundPage } from './pages/PlaygroundPage';

const NAV: readonly { route: Route; label: string; icon: typeof Cookie }[] = [
  { route: 'inspector', label: 'Inspector', icon: LayoutDashboard },
  { route: 'playground', label: 'Playground', icon: FlaskConical },
  { route: 'consent', label: 'Consent', icon: ShieldCheck },
  { route: 'docs', label: 'Docs', icon: BookOpen },
];

export function App() {
  return (
    <CookieProvider
      encryption
      consent={{ version: CONSENT_VERSION, onChange: logConsent, onViolation: logViolation }}
      onError={(error) => {
        console.warn(error);
      }}
    >
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </CookieProvider>
  );
}

function Shell() {
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  const shownRoute = useRef(route);

  // A hash change isn't a page load, so do what the browser would: new title, top of page, focus.
  useEffect(() => {
    document.title = `${NAV.find((n) => n.route === route)?.label ?? 'Demo'} · React Cookie Manager`;
    if (shownRoute.current === route) return;
    shownRoute.current = route;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route]);

  return (
    <>
      <a
        className="skip-link"
        href={href(route)}
        onClick={(e) => {
          e.preventDefault(); // "#main" would be read as a route
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href={href('inspector')}>
            <Cookie aria-hidden size={22} />
            <span>Cookie Manager</span>
            <span className="version">v{__APP_VERSION__}</span>
          </a>
          <nav aria-label="Main" className="nav">
            {NAV.map(({ route: r, label, icon: Icon }) => (
              <a key={r} href={href(r)} aria-current={route === r ? 'page' : undefined}>
                <Icon aria-hidden size={16} />
                <span>{label}</span>
              </a>
            ))}
          </nav>
          <ThemeSwitch />
        </div>
      </header>
      <main ref={main} className="page" tabIndex={-1}>
        {route === 'inspector' && <InspectorPage />}
        {route === 'playground' && <PlaygroundPage />}
        {route === 'consent' && <ConsentPage />}
        {route === 'docs' && <DocsPage />}
      </main>
      <footer className="footer">
        <span>
          Demo of <code>@blackbyte7/react-cookie-manager</code> v{__APP_VERSION__}. No third-party
          requests, no trackers, no external fonts.
        </span>
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
      </footer>
      {route !== 'consent' && <ConsentBanner />}
    </>
  );
}

function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const notify = useToast();
  return (
    <Segmented<Theme>
      label="Color theme"
      value={theme}
      onChange={(next) => {
        const { persisted } = setTheme(next);
        if (!persisted) {
          notify(
            'info',
            'Theme applied for this visit only',
            'Allow functional cookies on the Consent page to remember it.',
          );
        }
      }}
      options={[
        { value: 'light', label: <Sun size={15} aria-hidden />, title: 'Light theme' },
        { value: 'system', label: <Monitor size={15} aria-hidden />, title: 'System theme' },
        { value: 'dark', label: <Moon size={15} aria-hidden />, title: 'Dark theme' },
      ]}
    />
  );
}
