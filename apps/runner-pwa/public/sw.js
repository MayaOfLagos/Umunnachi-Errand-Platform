/**
 * Errand runner — service worker.
 *
 * What it does: makes a repeat visit load from disk instead of the network, and
 * replaces the browser's dead-dinosaur page with our own offline screen when the
 * signal drops. A rider in Umunnachi loses signal in patches on every route, so
 * a dropped connection is the normal case here, not the edge case.
 *
 * What it deliberately does NOT do: cache a single authenticated HTML page or
 * API response. **A rider's live delivery state must never come from a cache.**
 * Showing yesterday's copy of an offer, an order status or a wallet balance is
 * not a degraded experience — it is a rider riding to the wrong stall for a job
 * somebody else already took. Only content-hashed build assets and static brand
 * files are ever stored, and none of those contain anyone's data.
 *
 * The app is fully functional without this file. If registration fails, if the
 * browser has no service worker support, or if the caches are evicted, every
 * request simply goes to the network as it always did.
 *
 * Strategy copied from `apps/vendor-pwa/public/sw.js`, which is verified
 * working. Bump CACHE_VERSION to retire every previously stored asset.
 */

const CACHE_VERSION = 'v1';
const STATIC_CACHE = `errand-runner-static-${CACHE_VERSION}`;
const ASSET_CACHE = `errand-runner-assets-${CACHE_VERSION}`;
const OURS = /^errand-runner-/;

const OFFLINE_URL = '/offline';

/** Served on a failed navigation, so it must be cached before we need it. */
const PRECACHE = [OFFLINE_URL, '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // One bad URL must not fail the whole install, so add them individually.
      await Promise.all(
        PRECACHE.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => OURS.test(k) && k !== STATIC_CACHE && k !== ASSET_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

/** Signed out: drop everything we hold, so a shared phone keeps no trace. */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => OURS.test(k)).map((k) => caches.delete(k)))),
    );
  }
});

/** Content-hashed by the build: the URL changes when the bytes do, so this is safe forever. */
function isImmutableBuildAsset(url) {
  return url.pathname.startsWith('/_next/static/');
}

/** Our own static files — small, public, and rarely changed. */
function isBrandAsset(url) {
  return (
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/favicon.ico'
  );
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  return hit || (await network) || Response.error();
}

/** Always the live page; the offline screen only when the network truly fails. */
async function navigateNetworkFirst(request) {
  try {
    return await fetch(request);
  } catch (err) {
    const cache = await caches.open(STATIC_CACHE);
    const fallback = await cache.match(OFFLINE_URL);
    if (fallback) return fallback;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never touch writes, range requests, or anything cross-origin (Supabase included).
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Route handlers and auth callbacks are always live.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  if (url.pathname === '/logout') return;

  if (request.mode === 'navigate') {
    event.respondWith(navigateNetworkFirst(request));
    return;
  }

  if (isImmutableBuildAsset(url)) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
    return;
  }

  if (isBrandAsset(url)) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
    return;
  }

  // Everything else — RSC payloads, offers, orders, wallet, anything personal —
  // goes to the network. This is the line that keeps a stale delivery off a
  // rider's screen, so do not add a case below it.
});
