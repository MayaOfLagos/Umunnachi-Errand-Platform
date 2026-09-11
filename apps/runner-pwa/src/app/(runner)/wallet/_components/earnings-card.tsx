import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRightIcon } from 'lucide-react';
import { Card, CardFooter, Row, Rows, SectionLabel } from '@/components/oso/surface';
import { Money } from '@/components/oso/display';
import { InfoHint } from '@/components/oso/info-hint';
import { formatNaira, formatNumber, formatPercent } from '@/lib/format';
import type { EarningsSummary } from '@/lib/money';

/**
 * Where this month's money came from, and where the part that did not arrive
 * went.
 *
 * The commission line is **named**, on its own row, in the rider's currency.
 * Never "adjustment", never folded into a net figure the rider has to take on
 * trust — the difference between those two designs is the difference between a
 * platform a rider explains to their friends and one they warn them about.
 *
 * Where the resolved rate is zero the row is not rendered and neither is the
 * footer that explains it: a rider on a zero-rate platform sees no evidence the
 * machinery exists.
 */
export function EarningsCard({ summary }: { summary: EarningsSummary }) {
  const m = summary.month;
  const capped = summary.capKobo != null && summary.capKobo > 0;

  return (
    <section className="flex flex-col gap-2">
      <SectionLabel>This month</SectionLabel>
      <Card className="flex flex-col">
        {m.trips === 0 ? (
          <p className="text-ink-2 text-[15px] leading-relaxed">
            No delivered trips this month yet. The split of every fee, what Errand keeps and every
            tip shows up here as soon as you finish one.
          </p>
        ) : (
          <Rows>
            <Row label="Delivery fees" value={<Money kobo={m.feeKobo} />} />
            {summary.showCommission && (
              <Row
                label={
                  <span className="inline-flex items-center gap-1.5">
                    {summary.ratePct != null
                      ? `Errand ${formatPercent(summary.ratePct)}`
                      : "Errand's share"}
                    <InfoHint label="How Errand's share works">
                      Errand takes {formatPercent(summary.ratePct)} of the delivery fee on each
                      delivered trip
                      {capped
                        ? `, and never more than ${formatNaira(summary.capKobo)} from one trip`
                        : ''}
                      . It is taken from the fee only. Tips are never touched, and this is the whole
                      of it — there is nothing else deducted anywhere.
                    </InfoHint>
                  </span>
                }
                // "-N0" reads as a bug. A rate that exists but has taken nothing
                // this month is a real state -- every trip on this platform
                // settled before commission went live -- and a plain N0 says so
                // without implying a deduction happened.
                value={
                  <Money
                    kobo={m.commissionKobo}
                    tone={m.commissionKobo > 0 ? 'debit' : 'neutral'}
                    sign={m.commissionKobo > 0}
                  />
                }
              />
            )}
            <Row
              label={
                <span className="inline-flex items-center gap-1.5">
                  Tips
                  <span className="bg-go-wash text-go-ink rounded-pill px-2 py-0.5 text-[12px] font-semibold">
                    100% yours
                  </span>
                </span>
              }
              value={<Money kobo={m.tipsKobo} />}
            />
            <Row
              label={<span className="text-ink font-semibold">Paid to you</span>}
              value={<Money kobo={m.payoutKobo} tone="credit" sign={false} />}
            />
          </Rows>
        )}

        <CardFooter className="text-ink-2">
          {m.trips > 0 && (
            <span className="tabular-nums">
              {formatNumber(m.trips)} trip{m.trips === 1 ? '' : 's'}
            </span>
          )}
          {m.trips > 0 && summary.showCommission && <span aria-hidden> · </span>}
          {/* What was actually taken, not what the cap promises. The ₦200 cap is
              a real rule and it has never once bound: it starts biting above a
              ₦2,000 fee and the best-paid trip Errand has ever delivered paid
              ₦1,300, so every rider on the platform is on a flat percentage.
              Selling the cap here would be selling protection from trips that
              do not exist yet, and a rider who checks it against their own list
              finds it did nothing. It stays where it belongs — in the rate's
              terms on the plan screen, and on the trip where it actually bites,
              where the offer card says what it saved. */}
          {summary.showCommission &&
            summary.ratePct != null &&
            (m.commissionKobo > 0 ? (
              <span>
                Errand&rsquo;s share was {formatPercent(summary.ratePct)} of each delivery fee.
              </span>
            ) : (
              <span>Nothing has been taken from your fees this month.</span>
            ))}
          {!summary.showCommission && m.trips > 0 && (
            <span>Every naira of every fee and every tip is yours.</span>
          )}
        </CardFooter>
      </Card>

      <Link
        href={'/plan' as Route}
        className="bg-panel rounded-card flex min-h-14 items-center gap-3 px-4 py-3 shadow-[var(--ring-card),var(--shadow-card)] transition-transform active:scale-[0.99]"
      >
        <div className="min-w-0 flex-1">
          <p className="text-ink text-[15px] font-semibold">Your rate and plan</p>
          <p className="text-ink-2 truncate text-[13px]">
            {summary.showCommission && summary.ratePct != null
              ? `${formatPercent(summary.ratePct)} of each delivery fee`
              : 'See what each plan gives you'}
          </p>
        </div>
        <ChevronRightIcon className="text-ink-3 size-5 shrink-0" strokeWidth={2} aria-hidden />
      </Link>
    </section>
  );
}
