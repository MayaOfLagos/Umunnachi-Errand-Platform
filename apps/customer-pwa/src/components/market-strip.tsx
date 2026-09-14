import Link from 'next/link';
import type { Route } from 'next';
import { MARKET_DAYS } from '@/lib/catalogue/presentation';
import { cn } from '@/lib/cn';

/**
 * The four-day Igbo market week, as a row of chips with today's lit.
 *
 * Umunnachi's markets run on Eke, Orie, Afọ and Nkwọ, and which one is on
 * decides which stalls are trading. That is real content no other app has, and
 * it used to be a grey one-line note. Each chip filters the search page by day.
 */
export function MarketStrip({ today }: { today: string | null }) {
  return (
    <section aria-label="Market days">
      <p className="eyebrow text-ink-muted">
        {today ? (
          <>
            Today is <span className="text-ink">{today}</span>
          </>
        ) : (
          'Market days'
        )}
      </p>
      {/* One row, always. Four chips and three gaps want 294px and a 320px
          phone leaves 280, so `flex-wrap` dropped "Nkwọ" onto a line of its
          own — a four-day week that reads as three days and an afterthought.
          The same `scroll-x` row the search page draws these chips in. */}
      <div className="scroll-x -mx-5 mt-2.5 flex gap-2 px-5 pb-1 md:mx-0 md:px-0">
        {MARKET_DAYS.map((day) => {
          const on = day === today;
          return (
            <Link
              key={day}
              href={`/search?market=${encodeURIComponent(day)}` as Route}
              aria-current={on ? 'date' : undefined}
              className={cn(
                'text-body-sm inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 font-semibold transition active:scale-95',
                on
                  ? 'text-ink border-orange-100 bg-orange-50'
                  : 'border-ink/10 text-ink-soft bg-white',
              )}
            >
              {on && <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />}
              {day}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
