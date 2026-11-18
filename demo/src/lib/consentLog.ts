import type { ConsentState } from '@blackbyte7/react-cookie-manager';
import { useSyncExternalStore } from 'react';

export interface ConsentEvent {
  at: number;
  source: string | null;
  categories: ConsentState['categories'];
}

let events: readonly ConsentEvent[] = [];
const listeners = new Set<() => void>();

/** Wired to `consent.onChange` in App, so the Consent page can show what a CMP bridge would receive. */
export function logConsent(state: ConsentState) {
  events = [
    { at: Date.now(), source: state.source, categories: state.categories },
    ...events,
  ].slice(0, 6);
  for (const l of listeners) l();
}

export function useConsentLog() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => events,
  );
}
