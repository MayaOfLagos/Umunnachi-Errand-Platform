'use client';

/**
 * The loud element of the offer takeover (`01-DESIGN.md` §9): a ring that
 * drains over the offer's real remaining time, with the seconds counted down
 * in the middle. The CSS animation (`animate-drain`, defined once in
 * `globals.css` for exactly this) runs off `--ttl` set from the *remaining*
 * seconds at mount, not the offer's original TTL — a seeded demo offer can be
 * minutes old by the time a rider opens it, and what has to reach zero exactly
 * when the offer dies is the time left, not the time it started with.
 *
 * The numeric readout re-derives itself from `expiresAt` every tick rather
 * than counting down a local number, so it can never drift from the value
 * `runner_pending_offers.seconds_left` would give on a fresh read.
 *
 * `remaining` starts `null` and is only ever set inside an effect. Deriving it
 * from `Date.now()` during render would make the server's guess and the
 * browser's clock disagree by however long the response took to arrive — a
 * hydration mismatch on the very first paint. The `null` frame renders an
 * undrained ring for a moment (SSR and the first client render agree on
 * exactly that), then the effect fires once and the true countdown appears;
 * `<RelativeTime>` hits the same clock problem and is why the pattern exists.
 */
import * as React from 'react';
import { formatCountdown } from '@/lib/format';

const SIZE = 148;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function secondsUntil(iso: string): number {
  return Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 1000));
}

export interface CountdownRingProps {
  expiresAt: string;
  onExpire?: () => void;
}

export function CountdownRing({ expiresAt, onExpire }: CountdownRingProps) {
  const [remaining, setRemaining] = React.useState<number | null>(null);
  // The drain animation's duration, captured once real time is available so it
  // stays stable while `remaining` ticks every quarter second. The parent
  // remounts this whole component by `key={offer.id}` when the offer changes.
  const initialSecondsRef = React.useRef<number | null>(null);
  const firedRef = React.useRef(false);
  const onExpireRef = React.useRef(onExpire);
  onExpireRef.current = onExpire;

  React.useEffect(() => {
    const left = secondsUntil(expiresAt);
    initialSecondsRef.current = Math.max(1, left);
    setRemaining(left);

    const id = setInterval(() => {
      const next = secondsUntil(expiresAt);
      setRemaining(next);
      if (next <= 0 && !firedRef.current) {
        firedRef.current = true;
        onExpireRef.current?.();
      }
    }, 250);
    return () => clearInterval(id);
  }, [expiresAt]);

  const started = remaining !== null;
  const ringStyle = started
    ? ({
        '--ttl': `${initialSecondsRef.current}s`,
        '--ring-length': CIRCUMFERENCE,
      } as React.CSSProperties)
    : undefined;

  return (
    <div className="relative grid size-[148px] shrink-0 place-items-center">
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="-rotate-90"
        aria-hidden
      >
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--panel-2)"
          strokeWidth={STROKE}
        />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="var(--signal)"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          className={started ? 'animate-drain' : undefined}
          style={ringStyle}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="text-figure text-ink" role="timer" aria-live="off">
          {started ? formatCountdown(remaining) : '—:—'}
        </span>
      </div>
    </div>
  );
}
