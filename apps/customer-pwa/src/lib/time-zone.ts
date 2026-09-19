/**
 * The timezone a business day is measured in — `hours.timezone` (W8).
 *
 * Sixteen files across the apps wrote `'Africa/Lagos'` into their own
 * `Intl.DateTimeFormat` while the setting sat unread, so an admin moving the
 * platform's day would have moved every SQL total and no screen. DB-2's
 * `hours__timezone()` made the server side read the row and kept the literal
 * inside that one function as the value the row already holds; this is the same
 * shape for the app side. **Nothing else in this app may name a timezone.**
 *
 * WHY A MODULE VALUE. `formatDate(order.placed_at)` is called from about fifty
 * places, most of them client components several levels down, and threading a
 * timezone through all of them would be a worse bargain than one platform-wide
 * value set once per render. The layout reads the setting and calls
 * `setBusinessTimeZone` before anything formats: on the server for that
 * request's render, and again on the client through `<BusinessTimeZone>`, which
 * wraps the tree so it runs before its children do. Concurrent requests all set
 * the same string, so the only window is the moment after an admin changes the
 * setting, where a render already in flight may still use the previous one.
 */

/**
 * What the row ships as, used only when it cannot be read or is not a timezone
 * this runtime knows. It is the same last resort `hours__timezone()` keeps, and
 * it is deliberately not exported for anyone else to format with.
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
