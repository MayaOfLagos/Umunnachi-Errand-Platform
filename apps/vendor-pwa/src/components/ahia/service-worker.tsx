'use client';

import { useEffect } from 'react';

/**
 * Registers `/sw.js` so repeat visits load their build assets from disk and a
 * dropped connection shows our offline screen instead of the browser's error.
 *
 * Everything here is best-effort by design. No support, a failed registration,
 * an evicted cache — the app carries on exactly as it does today, because the
 * worker only ever fronts content-hashed assets and the offline page. Nothing
 * renders; this component exists for its effect.
 *
 * Development is excluded on purpose: a worker sitting in front of hot reload
 * serves stale bundles and wastes an afternoon.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    // Registering during load competes with the page's own requests for the
    // connection, so wait until the browser is quiet.
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Private mode, a locked-down browser, or the file behind a redirect.
        // The app does not depend on it, so there is nothing to report.
      });
    };

    if (document.readyState === 'complete') {
      register();
      return;
    }
    window.addEventListener('load', register);
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
