import { businessTimeZone, dateParts } from '@/lib/time-zone';

/**
 * The four-day Igbo market week — Eke, Orie, Afọ, Nkwọ. Client-safe.
 *
 * THE SERVER IS THE ANSWER. `vendor_dashboard_today.market_day` is computed by
 * `market_day()` from `market.eke_epoch_date` in `hours__timezone()`, and that
 * is what the hero shows. This file only exists for the moment the server's
 * value is missing, and it no longer has an epoch of its own: `MARKET_EPOCH`
 * was `2026-01-01` against a live row of `2026-09-09`, three days apart, so the
 * fallback named a DIFFERENT market day from the one the platform was actually
 * having (A-X3, fallback drift 2). The epoch and the timezone are passed in
 * from the settings now, and with neither the hero says no day at all rather
 * than the wrong one.
 */
export const MARKET_DAYS = ['Eke', 'Orie', 'Afọ', 'Nkwọ'] as const;
export type MarketDay = (typeof MARKET_DAYS)[number];

const DAY_MS = 86_400_000;

function utcDayNumber(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/**
 * Which market day `date` falls on, counted from `epoch` (an Eke day, as
 * `market.eke_epoch_date` holds it) in the business timezone. Null when the
 * epoch is not a date: no day is better than the wrong day.
 */
export function marketDayFor(
  epoch: string | null,
  date: Date = new Date(),
  timeZone = businessTimeZone(),
): MarketDay | null {
  if (!epoch || !/^\d{4}-\d{2}-\d{2}$/.test(epoch)) return null;
  const { y, m, d } = dateParts(date, timeZone);
  const [ey, em, ed] = epoch.split('-').map(Number) as [number, number, number];
  const diff = utcDayNumber(y, m, d) - utcDayNumber(ey, em, ed);
  const idx = ((diff % 4) + 4) % 4;
  return MARKET_DAYS[idx] ?? MARKET_DAYS[0];
}

export function isMarketDay(v: unknown): v is MarketDay {
  return typeof v === 'string' && (MARKET_DAYS as readonly string[]).includes(v);
}

/** The next occurrence of `day` counted from today, as a number of days. */
export function daysUntil(today: MarketDay, day: MarketDay): number {
  const from = MARKET_DAYS.indexOf(today);
  const target = MARKET_DAYS.indexOf(day);
  return (target - from + 4) % 4;
}
