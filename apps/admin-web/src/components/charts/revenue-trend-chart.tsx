'use client';

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { formatNaira } from '@/lib/format';

export interface RevenuePoint {
  /** ISO date (YYYY-MM-DD) */
  day: string;
  revenue_kobo: number;
  orders: number;
}

const config = {
  revenue: { label: 'Revenue', color: 'var(--chart-3)' },
} satisfies ChartConfig;

function dayLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-NG', { weekday: 'short' });
}

function compactNaira(kobo: number) {
  const n = kobo / 100;
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}m`;
  if (n >= 1_000) return `₦${Math.round(n / 1_000)}k`;
  return `₦${Math.round(n)}`;
}

export function RevenueTrendChart({ data }: { data: RevenuePoint[] }) {
  const rows = data.map((d) => ({ ...d, label: dayLabel(d.day), revenue: d.revenue_kobo }));
  return (
    <ChartContainer config={config} className="h-56 w-full">
      <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-revenue)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--color-revenue)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          className="text-[11px]"
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(v: number) => compactNaira(v)}
          className="text-[11px]"
        />
        <ChartTooltip
          cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
          content={
            <ChartTooltipContent
              formatter={(value, _name, item) => (
                <div className="flex w-full items-center justify-between gap-4">
                  <span className="text-muted-foreground">Revenue</span>
                  <span className="font-mono font-medium tabular-nums">
                    {formatNaira(Number(value))}
                    <span className="text-muted-foreground ml-1.5">
                      · {(item.payload as RevenuePoint).orders} orders
                    </span>
                  </span>
                </div>
              )}
            />
          }
        />
        {/* 2px line, no per-point dots, ≥8px hover marker (r=4) */}
        <Area
          dataKey="revenue"
          type="monotone"
          stroke="var(--color-revenue)"
          strokeWidth={2}
          fill="url(#revenueFill)"
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--background)' }}
        />
      </AreaChart>
    </ChartContainer>
  );
}
