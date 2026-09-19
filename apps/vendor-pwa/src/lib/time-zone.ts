/**
 * The timezone a business day is measured in — `hours.timezone` (W8).
 *
 * Four files in this app wrote `'Africa/Lagos'` (or a literal `+01:00`) into
 * their own date arithmetic while the setting sat unread, so an admin moving
 * the platform's day would have moved every SQL total and no screen. DB-2's
 * `hours__timezone()` made the server side read the row and kept the literal
 * inside that one function as the value the row already holds; this is the same
 * shape for the app side. **Nothing else in this app may name a timezone.**
 *
 * WHY A MODULE VALUE. `formatDateTime(order.placed_at)` is called from dozens of
 * places, most of them client components several levels down. The shell reads
 * the setting and calls `setBusinessTimeZone` before anything formats: on the
 * server for that request's render, and again on the client through
 * `<BusinessTimeZone>`, which wraps the tree so it runs before its children do.
 * Every concurrent render sets the same string, so the only window is the moment
 * after an admin changes the setting.
 */

/**
 * What the row ships as, used only when it cannot be read or is not a timezone
 * this runtime knows — the same last resort `hours__timezone()` keeps. Not
 * exported: nothing else may format with a literal.
 */
const SHIPPED_TIME_ZONE = 'Africa/Lagos';

let current: string = SHIPPED_TIME_ZONE;

/** `hours.timezone` out of `admin_settings_public`, checked against `Intl`. */
export function readTimeZone(settings: Record<string, unknown>): string {
  const raw = settings['hours.timezone'];
  const tz = typeof raw === 'string' ? raw.trim() : '';
  if (!tz) return SHIPPED_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    // A typo in the settings row must not throw a RangeError out of every date
    // on every screen.
    return SHIPPED_TIME_ZONE;
  }
}

export function setBusinessTimeZone(tz: string): void {
  current = tz;
}

/** The timezone every formatter in this app measures a day in. */
export function businessTimeZone(): string {
  return current;
}

// ---------------------------------------------------------------------------
// Calendar arithmetic in the business timezone
// ---------------------------------------------------------------------------

/** How far `timeZone` is from UTC at that instant, in milliseconds. */
function offsetMs(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  // `hour` comes back as 24 at midnight under hour12:false in some runtimes.
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') % 24,
    get('minute'),
    get('second'),
  );
  return asUtc - at;
}

/** The calendar date parts of `date` in the business timezone. */
export function dateParts(
  date: Date,
  timeZone = businessTimeZone(),
): {
  y: number;
  m: number;
  d: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/**
 * `YYYY-MM-DD` (a calendar date in the business timezone) → the UTC instants
 * bounding that day, as ISO strings a PostgREST filter takes.
 *
 * This replaced a literal `+01:00`, which was exact for Lagos and wrong for
 * every other value of the setting — and silently wrong, because the query
 * still returned rows.
 */
export function zonedDayBounds(
  dateStr: string,
  timeZone = businessTimeZone(),
): { start: string; end: string } {
  const startMs = zonedMidnight(dateStr, timeZone);
  // One calendar day later, not 24 hours: a zone with DST would be an hour out.
  const [y, m, d] = dateStr.split('-').map(Number) as [number, number, number];
  const nextStr = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return {
    start: new Date(startMs).toISOString(),
    end: new Date(zonedMidnight(nextStr, timeZone)).toISOString(),
  };
}

function zonedMidnight(dateStr: string, timeZone: string): number {
  const asUtc = Date.parse(`${dateStr}T00:00:00Z`);
  // Two passes: the first offset is read at the wrong instant when the zone
  // changed offset that night, the second lands on the right side of it.
  const once = asUtc - offsetMs(asUtc, timeZone);
  return asUtc - offsetMs(once, timeZone);
}
