/** Umunnachi runs on Lagos time; a rider's phone may not be set to it. */
const LAGOS = 'Africa/Lagos';

function lagosDateKey(d: Date): string {
  // en-CA gives yyyy-mm-dd, which sorts and compares as a plain string.
  return d.toLocaleDateString('en-CA', { timeZone: LAGOS });
}

/** A stable key to group trips by day, independent of the label shown. */
export function dayKey(value: string | null | undefined): string {
  if (!value) return 'unknown';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'unknown' : lagosDateKey(d);
}

/** "Today", "Yesterday", or "Wed, 3 Sep" — the sticky header above a day's trips. */
export function dayLabel(value: string | null | undefined): string {
  if (!value) return 'Unknown day';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Unknown day';

  const now = new Date();
  const key = lagosDateKey(d);
  if (key === lagosDateKey(now)) return 'Today';
  if (key === lagosDateKey(new Date(now.getTime() - 86_400_000))) return 'Yesterday';

  return d.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: LAGOS,
  });
}
