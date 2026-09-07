/**
 * The four-day Igbo market week — Eke, Orie, Afọ, Nkwọ — computed from a fixed
 * epoch in Africa/Lagos. Client-safe.
 *
 * Epoch: Obi's migration exposes `market_day` on `vendor_dashboard_today` from
 * the same epoch (documented in 08-FINDINGS). Until that lands the value below
 * is the provisional one; when the server disagrees, the server wins — pass the
 * server's `market_day` to `MarketDayHero` and this file is only the fallback.
 */
export const MARKET_DAYS = ['Eke', 'Orie', 'Afọ', 'Nkwọ'] as const;
export type MarketDay = (typeof MARKET_DAYS)[number];

/** A date (YYYY-MM-DD, Lagos) that is an Eke day. */
export const MARKET_EPOCH = '2026-01-01';

export const MARKET_TZ = 'Africa/Lagos';

const DAY_MS = 86_400_000;

/** Calendar date parts of `date` in the market's time zone. */
function lagosDateParts(date: Date): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MARKET_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day') };
}

function utcDayNumber(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** Which market day `date` (default now) falls on, in Africa/Lagos. */
export function marketDayFor(date: Date = new Date()): MarketDay {
  const { y, m, d } = lagosDateParts(date);
  const [ey, em, ed] = MARKET_EPOCH.split('-').map(Number) as [number, number, number];
  const diff = utcDayNumber(y, m, d) - utcDayNumber(ey, em, ed);
  const idx = ((diff % 4) + 4) % 4;
  return MARKET_DAYS[idx] ?? MARKET_DAYS[0];
}

export function isMarketDay(v: unknown): v is MarketDay {
  return typeof v === 'string' && (MARKET_DAYS as readonly string[]).includes(v);
}

/** The next occurrence of `day` counted from today, as a human phrase. */
export function daysUntil(day: MarketDay, from: Date = new Date()): number {
  const today = MARKET_DAYS.indexOf(marketDayFor(from));
  const target = MARKET_DAYS.indexOf(day);
  return (target - today + 4) % 4;
}
