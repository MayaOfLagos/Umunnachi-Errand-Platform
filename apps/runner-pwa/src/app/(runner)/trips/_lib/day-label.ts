/**
 * The business day, from `hours.timezone` (W8): which calendar day a trip
 * belongs to is a platform decision, not a phone's.
 */
import { businessTimeZone } from '@/lib/time-zone';

function dayKeyIn(d: Date): string {
  // en-CA gives yyyy-mm-dd, which sorts and compares as a plain string.
  return d.toLocaleDateString('en-CA', { timeZone: businessTimeZone() });
}

/** A stable key to group trips by day, independent of the label shown. */
export function dayKey(value: string | null | undefined): string {
  if (!value) return 'unknown';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'unknown' : dayKeyIn(d);
}

/** "Today", "Yesterday", or "Wed, 3 Sep" — the sticky header above a day's trips. */
export function dayLabel(value: string | null | undefined): string {
  if (!value) return 'Unknown day';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Unknown day';

  const now = new Date();
  const key = dayKeyIn(d);
  if (key === dayKeyIn(now)) return 'Today';
  if (key === dayKeyIn(new Date(now.getTime() - 86_400_000))) return 'Yesterday';

  return d.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: businessTimeZone(),
  });
}
