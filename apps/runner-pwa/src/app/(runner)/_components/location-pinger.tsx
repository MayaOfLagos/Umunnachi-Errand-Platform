'use client';

/**
 * Pings `runner_ping_location` while online — and only while online, and only
 * while the tab is actually visible (`03-CONTRACT.md` §1: riders are on
 * metered 3G, so this never streams continuously). Renders nothing.
 *
 * Calls the RPC straight from the browser client rather than through a server
 * action: this is telemetry running every ~20 seconds, and a wrapper written
 * for form-shaped mutations would add a round trip through the Next server for
 * no benefit — the vendor app's own `PhotoUpload` calls storage the same way.
 * The interval self-adjusts to whatever `next_ping_seconds` the RPC hands
 * back, so an admin setting change takes effect without a redeploy.
 */
import * as React from 'react';
import { createBrowserClient } from '@errand/api-client/browser';
import { logRunnerEvent } from '../_lib/actions';

const DEFAULT_INTERVAL_MS = 20_000;
const RETRY_AFTER_DENIAL_MS = 5 * 60_000;

type BrowserClient = ReturnType<typeof createBrowserClient>;
interface Coords {
  latitude: number;
  longitude: number;
  heading: number | null;
  speed: number | null;
  accuracy: number;
}

/** Sends one ping; resolves with how long to wait before the next one. */
async function ping(sb: BrowserClient, coords: Coords): Promise<number> {
  try {
    const { data, error } = await sb.rpc('runner_ping_location', {
      _lat: coords.latitude,
      _lng: coords.longitude,
      _heading: coords.heading ?? undefined,
      _speed: coords.speed ?? undefined,
      _accuracy: coords.accuracy ?? undefined,
    });
    if (error) throw error;
    const next =
      data && typeof data === 'object' && 'next_ping_seconds' in data
        ? Number((data as { next_ping_seconds?: unknown }).next_ping_seconds)
        : NaN;
    return Number.isFinite(next) && next > 0 ? next * 1000 : DEFAULT_INTERVAL_MS;
  } catch {
    return DEFAULT_INTERVAL_MS;
  }
}

export function LocationPinger({ online }: { online: boolean }) {
  const deniedLoggedRef = React.useRef(false);

  React.useEffect(() => {
    if (!online || typeof window === 'undefined' || !('geolocation' in navigator)) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sb = createBrowserClient();

    function schedule(delayMs: number) {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(tick, delayMs);
    }

    function tick() {
      if (cancelled || document.visibilityState !== 'visible') {
        // Not visible: try again shortly rather than pinging in the background.
        schedule(DEFAULT_INTERVAL_MS);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          const { latitude, longitude, heading, speed, accuracy } = pos.coords;
          void ping(sb, { latitude, longitude, heading, speed, accuracy }).then(schedule);
        },
        () => {
          // Permission denied or unavailable. Tell support once, then back off —
          // a rider who said no does not need to be asked every 20 seconds.
          if (!deniedLoggedRef.current) {
            deniedLoggedRef.current = true;
            void logRunnerEvent({ action: 'shift.location_denied' });
          }
          schedule(RETRY_AFTER_DENIAL_MS);
        },
        { enableHighAccuracy: false, maximumAge: 15_000, timeout: 10_000 },
      );
    }

    tick();
    // The tab just came back: do not make the rider wait out whatever was left
    // of the previous interval before their position updates again.
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [online]);

  return null;
}
