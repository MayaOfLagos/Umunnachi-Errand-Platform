'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

export interface OrdersByHourPoint {
  hour: number;
  orders: number;
}

// Single series — one ink value from the Neutral chart ramp. No legend needed;
// the card title names the series.
const config = {
  orders: { label: 'Orders', color: 'var(--chart-3)' },
} satisfies ChartConfig;

function hourLabel(h: number) {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

export function OrdersByHourChart({ data }: { data: OrdersByHourPoint[] }) {
  const rows = data.map((d) => ({ ...d, label: hourLabel(d.hour) }));
  return (
    <ChartContainer config={config} className="h-56 w-full">
      <BarChart
        data={rows}
        barCategoryGap="22%"
        margin={{ top: 4, right: 4, bottom: 0, left: -20 }}
      >
        {/* Recessive grid: horizontal only, dashed, border token */}
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          interval={2}
          className="text-[11px]"
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          width={32}
          className="text-[11px]"
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
          content={<ChartTooltipContent labelFormatter={(l) => `${l} today`} />}
        />
        {/* 4px rounded data-ends anchored to the baseline; thin bars */}
        <Bar dataKey="orders" fill="var(--color-orders)" radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ChartContainer>
  );
}
