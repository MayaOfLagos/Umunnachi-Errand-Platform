'use client';

import { useEffect } from 'react';

/**
 * Registers `/sw.js` so a repeat visit loads its build assets from disk and a
 * dropped signal shows our offline screen instead of the browser's error page.
 *
 * Every part of this is best-effort by design. No service worker support, a
 * failed registration, an evicted cache — the app carries on exactly as it does
 * now, because the worker only ever fronts content-hashed assets and one static
 * page. Nothing renders; this component exists for its effect.
 *
 * Development is excluded deliberately: a worker sitting in front of hot reload
 * serves stale bundles and wastes an afternoon working out why.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    // Registering during load competes with the page's own requests for a
    // connection the rider is paying for, so wait until the browser is quiet.
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Private mode, a locked-down browser, or the file behind a redirect.
        // Nothing depends on it, so there is nothing to report.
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
