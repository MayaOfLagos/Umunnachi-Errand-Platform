'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * `useMediaQuery('(min-width: 768px)')` — true when the query matches.
 * `serverFallback` is what the server render (and the first client paint) assumes; pick
 * the value that avoids a layout jump for the common case.
 */
export function useMediaQuery(query: string, serverFallback = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverFallback,
  );
}

/** Tailwind `md` breakpoint — the line between Dialog and Drawer. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 768px)', true);
}
