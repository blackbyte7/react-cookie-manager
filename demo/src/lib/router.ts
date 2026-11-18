import { useSyncExternalStore } from 'react';

export const ROUTES = ['inspector', 'playground', 'consent', 'docs'] as const;
export type Route = (typeof ROUTES)[number];

const parse = (): Route => {
  const id = window.location.hash.replace(/^#\/?/, '');
  return (ROUTES as readonly string[]).includes(id) ? (id as Route) : 'inspector';
};

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
};

/** Tiny hash router: the URL is the source of truth, so reloads and shared links keep the tab. */
export function useRoute(): Route {
  return useSyncExternalStore(subscribe, parse, () => 'inspector' as const);
}

export const href = (route: Route) => `#/${route}`;
