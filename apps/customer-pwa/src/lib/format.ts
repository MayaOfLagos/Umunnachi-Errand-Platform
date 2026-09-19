/**
 * The business day, from `hours.timezone` (W8) — a customer's phone may not
 * be set to it, and the platform's day is not a phone's business. One reader,
 * so an admin who moves the platform moves every date on every screen with it.
 */
import { businessTimeZone } from '@/lib/time-zone';

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatNaira(kobo: number | null | undefined): string {
  const naira = (kobo ?? 0) / 100;
  // A NARROW NO-BREAK space (U+202F), not a thin one (U+2009). Set tight, the
  // sign's crossbars land on the first digit and a small price reads as
  // struck-through money, which is why Lot A asked for a space at all
  // (06-REQUESTS) — but a thin space breaks. At 320 the profile's referral
  // pitch put "first order of" plus the sign at the end of one line and
  // "1,000 or more" at the start of the next, stranding the sign with no money
  // after it. U+202F is the same width and does not break (Lot D).
  return `₦\u202F${naira.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
}

/**
 * Naira with the kobo kept when there are any: "₦6,100.18", but "₦5,500".
 *
 * For figures a customer is meant to add up — a cancel's refund and the shares
 * beside it sum to exactly what was paid, and rounding each one to the naira
 * can leave the four a naira short of the total they are explaining.
 */
export function formatNairaExact(kobo: number | null | undefined): string {
  const k = Math.trunc(kobo ?? 0);
  if (k % 100 === 0) return formatNaira(k);
  const naira = k / 100;
  return `₦ ${naira.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters == null) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatEta(minutes: number | null | undefined): string {
  if (minutes == null) return '—';
  if (minutes < 1) return 'less than 1 min';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * Humanised distance from now, in **both** directions: "5m ago", "in 9d".
 *
 * The previous version clamped the future to zero (`Math.max(0, now - then)`),
 * so anything ahead of the clock read "just now" — a delivery window twenty
 * minutes away and a payment due next week both announced as already behind
 * you. The same bug shipped twice in this codebase before: once on a rider's
 * offer countdown and once on a billing period, which is why the runner app's
 * `formatRelativeTime` was rewritten this way and why this one now matches it.
 *
 * Elapsed time rounds DOWN ("5d ago" means at least five days have passed);
 * a countdown rounds UP ("in 9d" means within nine days, never a day more).
 * Rounding the same way in both directions is what produces the bug: a
 * countdown that floors says "in 0 days" for something happening this evening.
 */
export function formatRelativeTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '—';

  const signed = Date.now() - d.getTime();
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
  if (day < 7) return say(day, 'd');

  // Beyond a week, a date is more use than a count — but only looking back.
  // "in 12d" still beats a bare date for something that has not happened.
  if (!past) {
    const months = round(ms / 2_592_000_000);
    return months < 12 ? say(round(ms / 86_400_000), 'd') : say(round(ms / 31_536_000_000), 'y');
  }
  return d.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    timeZone: businessTimeZone(),
  });
}

export function formatTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleTimeString('en-NG', {
    hour: 'numeric',
    minute: '2-digit',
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
  return `${formatDate(d)} · ${formatTime(d)}`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?'
  );
}
