'use client';

import * as React from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { formatNaira } from '@/lib/format';
import {
  LEDGER_SOURCES,
  ledgerSourceColor,
  ledgerSourceLabel,
  type LedgerSource,
} from '@/components/money/ledger-labels';

export interface EarningsPoint {
  day: string;
  vendor_commission_kobo: number;
  service_fee_kobo: number;
  runner_commission_kobo: number;
  vendor_subscription_kobo: number;
  runner_subscription_kobo: number;
  runner_payout_fee_kobo: number;
  runner_incentive_kobo: number;
  refund_kobo: number;
  adjustment_kobo: number;
  referral_kobo: number;
  cancellation_retained_kobo: number;
  refund_deduction_kobo: number;
}

type SourceKey = Exclude<keyof EarningsPoint, 'day'>;

const COLUMN: Record<LedgerSource, SourceKey> = {
  vendor_commission: 'vendor_commission_kobo',
  service_fee: 'service_fee_kobo',
  runner_commission: 'runner_commission_kobo',
  vendor_subscription: 'vendor_subscription_kobo',
  runner_subscription: 'runner_subscription_kobo',
  runner_payout_fee: 'runner_payout_fee_kobo',
  runner_incentive: 'runner_incentive_kobo',
  refund: 'refund_kobo',
  adjustment: 'adjustment_kobo',
  referral: 'referral_kobo',
  cancellation_retained: 'cancellation_retained_kobo',
  refund_deduction: 'refund_deduction_kobo',
};

function compactNaira(kobo: number) {
  const n = kobo / 100;
  if (Math.abs(n) >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}m`;
  if (Math.abs(n) >= 1_000) return `₦${Math.round(n / 1_000)}k`;
  return `₦${Math.round(n)}`;
}

/** Monday-anchored week start for an ISO date, as an ISO date. */
function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

function weekLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
  });
}

/**
 * Errand's earnings, stacked by the lever that produced them.
 *
 * Weekly buckets, not daily. Subscription income arrives once a month per
 * subscriber and commission arrives per delivery, so ninety daily columns is
 * eighty-odd empty ones and a handful of spikes — a shape that says nothing
 * about which lever is growing. Thirteen weeks reads as a trend, which is the
 * question the page is for.
 *
 * One scale, no second axis: gross order value is roughly six times larger and
 * would flatten every series here into the floor. GMV is in the figures above,
 * where the relationship between the two is stated as a take rate rather than
 * drawn as a line nobody can read against.
 *
 * Only sources with money in the window get a series. A legend with five
 * permanently-empty entries teaches an operator to stop reading the legend.
 */
export function EarningsSourceChart({ data, days = 90 }: { data: EarningsPoint[]; days?: number }) {
  const weeks = React.useMemo(() => {
    const window = data.slice(-days);
    const byWeek = new Map<string, EarningsPoint & { label: string }>();
    for (const row of window) {
      const key = weekStart(row.day);
      const acc =
        byWeek.get(key) ??
        ({
          day: key,
          label: weekLabel(key),
          vendor_commission_kobo: 0,
          service_fee_kobo: 0,
          runner_commission_kobo: 0,
          vendor_subscription_kobo: 0,
          runner_subscription_kobo: 0,
          runner_payout_fee_kobo: 0,
          runner_incentive_kobo: 0,
          refund_kobo: 0,
          adjustment_kobo: 0,
        } as EarningsPoint & { label: string });
      for (const col of Object.values(COLUMN)) acc[col] += row[col] ?? 0;
      byWeek.set(key, acc);
    }
    return [...byWeek.values()].sort((a, b) => a.day.localeCompare(b.day));
  }, [data, days]);

  const active = React.useMemo(
    () => LEDGER_SOURCES.filter((s) => weeks.some((w) => w[COLUMN[s]] !== 0)),
    [weeks],
  );

  // Keys are the data keys, so ChartContainer's generated `--color-<key>` vars,
  // the tooltip and the legend all resolve off the same name. Doing it any other
  // way renders a chart with an unlabelled legend and invisible series.
  const config = React.useMemo(
    () =>
      Object.fromEntries(
        active.map((s) => [
          COLUMN[s],
          { label: ledgerSourceLabel(s), color: ledgerSourceColor(s) },
        ]),
      ) as ChartConfig,
    [active],
  );

  if (active.length === 0 || weeks.length === 0) {
    return (
      <div className="text-muted-foreground flex h-64 items-center justify-center text-sm">
        No earnings recorded in this window.
      </div>
    );
  }

  return (
    <ChartContainer config={config} className="h-72 w-full">
      <BarChart data={weeks} margin={{ top: 8, right: 8, bottom: 0, left: -4 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={16}
          className="text-[11px]"
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={52}
          tickFormatter={(v: number) => compactNaira(v)}
          className="text-[11px]"
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
          content={
            <ChartTooltipContent
              indicator="dot"
              labelFormatter={(label) => `Week of ${label}`}
              formatter={(value, name) => (
                <div className="flex w-full items-center justify-between gap-6">
                  <span className="text-muted-foreground">
                    {config[name as string]?.label ?? String(name)}
                  </span>
                  <span className="font-mono font-medium tabular-nums">
                    {formatNaira(Number(value))}
                  </span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        {active.map((s, i) => (
          <Bar
            key={s}
            dataKey={COLUMN[s]}
            stackId="earnings"
            fill={`var(--color-${COLUMN[s]})`}
            radius={i === active.length - 1 ? [3, 3, 0, 0] : 0}
            // Recharts grows a bar from zero height on every mount AND on every
            // resize. On an ops screen that is a second and a half before the
            // numbers can be read, and it is why the first screenshots of this
            // chart came back as an empty pair of axes.
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
