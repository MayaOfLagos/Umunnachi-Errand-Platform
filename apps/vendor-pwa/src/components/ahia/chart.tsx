'use client';

/**
 * Charts — shadcn `chart` (Recharts) under the preset: 2px lines, 4px rounded bar ends,
 * accent series, recessive hairline grid, 11px faint axes. Two ready shapes plus the
 * primitives for anything custom.
 *
 *   <TrendChart data={days.map(d => ({ label: d.market_day, value: d.revenue_kobo }))} format={compactNaira} tooltipFormat={formatNaira} />
 *   <BarsChart data={hours.map(h => ({ label: h.hour, value: h.orders }))} />
 */
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { cn } from '@/lib/utils';

export {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
};

export interface ChartPoint {
  label: string;
  value: number;
}

export interface SimpleChartProps {
  data: ChartPoint[];
  /** Series name shown in the tooltip. */
  name?: string;
  /** Axis tick formatter. */
  format?: (v: number) => string;
  /** Tooltip value formatter (defaults to `format`). */
  tooltipFormat?: (v: number) => string;
  /** Tailwind height class (default h-56). */
  className?: string;
  /** Show every nth x label (default auto). */
  tickInterval?: number | 'preserveStartEnd';
}

const AXIS = {
  tickLine: false,
  axisLine: false,
  tickMargin: 8,
  className: 'text-[11px] fill-text-faint',
} as const;

export function TrendChart({
  data,
  name = 'Value',
  format,
  tooltipFormat = format,
  className,
  tickInterval = 'preserveStartEnd',
}: SimpleChartProps) {
  const config = { value: { label: name, color: 'var(--accent)' } } satisfies ChartConfig;
  const id = `trend-${name.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <ChartContainer config={config} className={cn('h-56 w-full', className)}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-hairline" />
        <XAxis dataKey="label" interval={tickInterval} {...AXIS} />
        <YAxis width={44} tickFormatter={format} {...AXIS} />
        <ChartTooltip
          cursor={{ stroke: 'var(--hairline)', strokeWidth: 1 }}
          content={
            <ChartTooltipContent
              formatter={(v) => (tooltipFormat ? tooltipFormat(Number(v)) : String(v))}
            />
          }
        />
        <Area
          dataKey="value"
          name={name}
          type="monotone"
          stroke="var(--color-value)"
          strokeWidth={2}
          fill={`url(#${id})`}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
        />
      </AreaChart>
    </ChartContainer>
  );
}

export function BarsChart({
  data,
  name = 'Value',
  format,
  tooltipFormat = format,
  className,
  tickInterval,
}: SimpleChartProps) {
  const config = { value: { label: name, color: 'var(--accent)' } } satisfies ChartConfig;
  return (
    <ChartContainer config={config} className={cn('h-56 w-full', className)}>
      <BarChart
        data={data}
        barCategoryGap="22%"
        margin={{ top: 4, right: 4, bottom: 0, left: -20 }}
      >
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-hairline" />
        <XAxis dataKey="label" interval={tickInterval} {...AXIS} />
        <YAxis allowDecimals={false} width={32} tickFormatter={format} {...AXIS} />
        <ChartTooltip
          cursor={{ fill: 'var(--accent-soft)', opacity: 0.6 }}
          content={
            <ChartTooltipContent
              formatter={(v) => (tooltipFormat ? tooltipFormat(Number(v)) : String(v))}
            />
          }
        />
        <Bar
          dataKey="value"
          name={name}
          fill="var(--color-value)"
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
        />
      </BarChart>
    </ChartContainer>
  );
}
