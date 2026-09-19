import { businessTimeZone } from '@/lib/time-zone';

/** Money is integer kobo everywhere. `formatNaira(435000)` → "₦4,350". */
export function formatNaira(kobo: number | null | undefined): string {
  const value = Math.round((kobo ?? 0) / 100);
  return `₦${value.toLocaleString('en-NG')}`;
}

/** Keep the kobo when it matters (unit prices): `formatNairaExact(123450)` → "₦1,234.50". */
export function formatNairaExact(kobo: number | null | undefined): string {
  const n = (kobo ?? 0) / 100;
  return `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Axis ticks and tight cards: ₦1.2m · ₦45k · ₦800. */
export function compactNaira(kobo: number | null | undefined): string {
  const n = (kobo ?? 0) / 100;
  if (Math.abs(n) >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  if (Math.abs(n) >= 1_000) return `₦${Math.round(n / 1_000)}k`;
  return `₦${Math.round(n)}`;
}

export function formatNumber(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString('en-NG');
}

export function formatMinutes(m: number | null | undefined): string {
  const v = m ?? 0;
  if (v < 1) return '—';
  if (v < 60) return `${Math.round(v)} min`;
  const h = Math.floor(v / 60);
  const rem = Math.round(v % 60);
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

export function formatSeconds(s: number | null | undefined): string {
  const v = s ?? 0;
  if (v < 60) return `${Math.round(v)}s`;
  return formatMinutes(v / 60);
}

/**
 * Humanised distance from now, in both directions: "5d ago", "in 9d".
 * Renewal dates and grace windows are in the future, so a future instant
 * must not collapse to "just now".
 */
export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const signed = Date.now() - then;
  const past = signed >= 0;
  const ms = Math.abs(signed);
  // Elapsed time rounds down ("5d ago" = at least five days); a countdown
  // rounds up ("in 9d" = within nine days), which is how `days_left` counts.
  const round = past ? Math.floor : Math.ceil;
  const say = (v: number, unit: string) => (past ? `${v}${unit} ago` : `in ${v}${unit}`);
  const min = round(ms / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return say(min, 'm');
  const hr = round(ms / 3_600_000);
  if (hr < 24) return say(hr, 'h');
  return say(round(ms / 86_400_000), 'd');
}

/** "08:12" in the platform's own timezone (`hours.timezone`, W8). */
export function formatClock(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: businessTimeZone(),
  }).format(d);
}

/** "6 Sep 2026, 09:14" in the platform's timezone, for tooltips and detail pages. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: businessTimeZone(),
  }).format(d);
}

/** Up to two initials for an avatar fallback; "V" when the name is empty. */
export function initials(name: string | null | undefined): string {
  const out = (name ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return out || 'V';
}

export function pct(numerator: number, denominator: number): string {
  if (!denominator) return '0%';
  return `${Math.round((numerator / denominator) * 100)}%`;
}

/** "+234 801 234 5678" for display; input stays E.164. */
export function formatPhone(raw: string | null | undefined): string {
  const e164 = normalizePhone(raw);
  if (!e164) return '—';
  const m = /^\+234(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+234 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** "3 orders" / "1 order" — plural helper for sentences. */
export function count(n: number, singular: string, plural = `${singular}s`): string {
  return `${n.toLocaleString('en-NG')} ${n === 1 ? singular : plural}`;
}

/** `auth.users.phone` / `profiles.phone` are stored without the `+`; always compare normalised. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/[^\d+]/g, '');
  if (!digits) return null;
  return digits.startsWith('+') ? digits : `+${digits}`;
}
