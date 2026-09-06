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

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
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
