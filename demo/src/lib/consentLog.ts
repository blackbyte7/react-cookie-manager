import type { ConsentState, ConsentViolation } from '@blackbyte7/react-cookie-manager';
import { useSyncExternalStore } from 'react';

type Logged<T> = T & { id: number; at: number };

/** The last few events of one kind, readable from React. */
function createLog<T extends object>(limit = 6) {
  let nextId = 0;
  let events: readonly Logged<T>[] = [];
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    add: (event: T) => {
      events = [{ ...event, id: nextId++, at: Date.now() }, ...events].slice(0, limit);
      for (const l of listeners) l();
    },
    useEvents: () => useSyncExternalStore(subscribe, () => events),
  };
}

const consentLog = createLog<Pick<ConsentState, 'source' | 'categories'>>();
const violationLog = createLog<ConsentViolation>();

/** Wired to `consent.onChange` in App, so the Consent page can show what a backend would receive. */
export const logConsent = ({ source, categories }: ConsentState) => {
  consentLog.add({ source, categories });
};
/** Wired to `consent.onViolation`. */
export const logViolation = violationLog.add;

export const useConsentLog = consentLog.useEvents;
export const useViolationLog = violationLog.useEvents;
