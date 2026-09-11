import { Card, SectionLabel } from '@/components/oso/surface';
import { Money } from '@/components/oso/display';
import { formatNaira, formatNumber } from '@/lib/format';
import type { Breakeven } from '@/lib/money';
import { cn } from '@/lib/utils';

/**
 * The break-even, in the rider's own numbers:
 *
 *   *"You did 39 trips in the last 30 days. On Runner Plus you would have kept
 *   ₦1,640 more."*
 *
 * Design §4.3 says this converts better than any badge, and the reason is that
 * it is checkable: a rider can open their trip list and add it up. Which is also
 * the reason it is computed per trip rather than as
 * `trips × average fee × rate difference` — each trip is
 * `least(fee × pct, cap)` under both plans, and on a long run the cap binds
 * under one and not the other. A number a rider can disprove with their own
 * trips is worse than no number at all.
 *
 * **Two things it will happily say that an advert would not.** With no history
 * it says so plainly and shows nothing. And when the honest answer is that the
 * rider's current plan is costing them money, it says that too — on the seeded
 * database that is exactly what it tells the rider holding Runner Plus. A line
 * that can only ever recommend an upgrade is not worth believing.
 *
 * Server-safe.
 */
export function BreakevenCard({ breakeven }: { breakeven: Breakeven }) {
  const { windowDays, trips, options, best } = breakeven;

  if (!breakeven.hasHistory) {
    return (
      <section className="flex flex-col gap-2">
        <SectionLabel>Which plan pays you most</SectionLabel>
        <Card>
          <p className="text-ink-2 text-[15px] leading-relaxed">
            You have not delivered anything in the last {windowDays} days, so there is nothing to
            compare yet. Once you have ridden a few jobs this works out, from your real trips, which
            plan would have left you with the most.
          </p>
        </Card>
      </section>
    );
  }

  const alternatives = options.filter((o) => !o.isCurrent);

  return (
    <section className="flex flex-col gap-2">
      <SectionLabel>Which plan pays you most</SectionLabel>
      <Card className="flex flex-col gap-3">
        <p className="text-ink text-[16px] leading-relaxed">
          You did{' '}
          <span className="font-semibold tabular-nums">
            {formatNumber(trips)} trip{trips === 1 ? '' : 's'}
          </span>{' '}
          in the last {windowDays} days.{' '}
          {best ? (
            <>
              On <span className="font-semibold">{best.name}</span> you would have kept{' '}
              <span className="text-go-ink font-semibold">{formatNaira(best.deltaKobo)} more</span>,
              after paying for it.
            </>
          ) : (
            <>No other plan would have left you better off on those trips.</>
          )}
        </p>

        <div className="bg-panel-2 rounded-control flex flex-col gap-2 p-3.5">
          {alternatives.map((o) => (
            <div key={o.code ?? o.planId} className="flex items-baseline justify-between gap-4">
              <span className="text-ink-2 min-w-0 truncate text-[14.5px]">
                {o.name}
                {o.priceKobo > 0 ? ` · ${formatNaira(o.priceKobo)}/mo` : ' · free'}
              </span>
              <span
                className={cn(
                  'shrink-0 text-[14.5px] font-semibold tabular-nums',
                  o.deltaKobo > 0 ? 'text-go-ink' : 'text-ink-2',
                )}
              >
                {o.deltaKobo === 0 ? (
                  'the same'
                ) : (
                  <>
                    <Money kobo={o.deltaKobo} tone="neutral" sign />{' '}
                    {o.deltaKobo > 0 ? 'better' : 'worse'}
                  </>
                )}
              </span>
            </div>
          ))}
        </div>

        <p className="text-ink-3 text-[13px] leading-relaxed">
          Worked out trip by trip on what you actually delivered, with each plan&rsquo;s own cap
          applied, and the monthly price taken off. Tips make no difference either way — no plan
          touches them.
        </p>
      </Card>
    </section>
  );
}
