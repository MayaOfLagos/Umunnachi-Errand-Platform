'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * `useMediaQuery('(min-width: 768px)')` — true while the query matches.
 * `serverFallback` is what the server render and the first client paint assume;
 * pick the value that avoids a layout jump for the common case. On this app the
 * common case is a 360px phone, so most callers want `false`.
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

/** True on a pointer that can hover — a mouse, not a thumb. */
export function useHasHover(): boolean {
  return useMediaQuery('(hover: hover) and (pointer: fine)', false);
}
