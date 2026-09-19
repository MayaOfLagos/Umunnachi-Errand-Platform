/**
 * Formatting for the runner app. Money is integer kobo everywhere on the
 * platform (`03-CONTRACT.md` §1), so every helper here takes kobo and never a
 * float — a rider's fee must not pick up a rounding error on its way to a span.
 *
 * Client-safe: no server imports, so both `display.tsx` and any client component
 * can use these directly.
 */

/** `formatNaira(435000)` → "₦4,350". The default everywhere a fee is shown. */
export function formatNaira(kobo: number | null | undefined): string {
  const value = Math.round((kobo ?? 0) / 100);
  return `₦${value.toLocaleString('en-NG')}`;
}

/** Keeps the kobo, for a ledger line that must reconcile: "₦1,234.50". */
export function formatNairaExact(kobo: number | null | undefined): string {
  const n = (kobo ?? 0) / 100;
  return `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatNumber(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString('en-NG');
}

/**
 * A rate, without the decimals nobody asked for: `10` → "10%", `7.5` → "7.5%".
 *
 * Postgres hands these over as `numeric(5,2)`, so 10 arrives as `10.00` and a
 * naive template string puts "10.00%" on a card whose whole job is to be read
 * at a glance. Trailing zeros go, the point goes with them if nothing is left,
 * and a genuine 2.25% survives intact. The vendor build shipped "5.%" from a
 * blunter version of this, which is the other way to get it wrong.
 */
export function formatPercent(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${value.toFixed(2).replace(/\.?0+$/, '')}%`;
}

/** A rating out of 5, to one place: "4.8". A runner with no trips has none. */
export function formatRating(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return value.toFixed(1);
}

/**
 * Distance as a rider thinks about it: metres under a kilometre, then one
 * decimal. `formatDistance(2400)` → "2.4 km".
 */
export function formatDistance(meters: number | null | undefined): string {
  if (meters == null || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/** A countdown, always two digits: `formatCountdown(9)` → "0:09". */
export function formatCountdown(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(seconds ?? 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(minutes: number | null | undefined): string {
  const v = minutes ?? 0;
  if (v < 1) return '—';
  if (v < 60) return `${Math.round(v)} min`;
  const h = Math.floor(v / 60);
  const rem = Math.round(v % 60);
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

/**
 * Humanised distance from now, in **both** directions: "5m ago", "in 9d".
 *
 * A future instant must not collapse to "just now" — offers expire, payouts
 * land, and a rider reading "just now" about something 20 seconds away is being
 * told the wrong thing. Elapsed time rounds down ("5d ago" means at least five
 * days); a countdown rounds up ("in 9d" means within nine days).
 */
export function formatRelativeTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const then = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (Number.isNaN(then)) return '—';

  const signed = Date.now() - then;
  const past = signed >= 0;
  const ms = Math.abs(signed);
  const round = past ? Math.floor : Math.ceil;
  const say = (v: number, unit: string) => (past ? `${v}${unit} ago` : `in ${v}${unit}`);

  const sec = round(ms / 1000);
  if (sec < 45) return past ? 'just now' : `in ${Math.max(1, sec)}s`;
  const min = round(ms / 60_000);
  if (min < 60) return say(min, 'm');
  const hr = round(ms / 3_600_000);
  if (hr < 24) return say(hr, 'h');
  const day = round(ms / 86_400_000);
  if (day < 30) return say(day, 'd');
  const mon = round(ms / 2_592_000_000);
  if (mon < 12) return say(mon, 'mo');
  return say(round(ms / 31_536_000_000), 'y');
}

/**
 * The business day, from `hours.timezone` (W8) — a rider's phone may not be
 * set to it, and the platform's day is not a phone's business.
 */
import { businessTimeZone } from '@/lib/time-zone';

export function formatTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: businessTimeZone(),
  });
}

export function formatDate(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: businessTimeZone(),
  });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '—';
  return `${formatDate(d)}, ${formatTime(d)}`;
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** `+2348012345678` → "+234 801 234 5678", so a rider can read it back aloud. */
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return '—';
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length === 13) {
    return `+234 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return raw;
}

/** `runner_accepted` → "Runner accepted". For a code we have no copy for yet. */
export function humanize(value: string | null | undefined): string {
  if (!value) return '';
  const words = value.replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
