export function formatNaira(kobo: number | null | undefined): string {
  const value = Math.round((kobo ?? 0) / 100);
  return `₦${value.toLocaleString('en-NG')}`;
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

/**
 * Humanised distance from now, in both directions: "5d ago", "in 9d".
 * Billing periods, grace windows and scheduled announcements are in the
 * future, so a future instant must not collapse to "just now".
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

/** Up to two initials for an avatar fallback; "AD" when the name is empty. */
export function initials(name: string | null | undefined): string {
  const out = (name ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return out || 'AD';
}

export function pct(numerator: number, denominator: number): string {
  if (!denominator) return '0%';
  return `${Math.round((numerator / denominator) * 100)}%`;
}
