import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import type { LucideIcon } from 'lucide-react';
import { ArrowRightIcon, TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { Surface } from '@/components/ahia/surface';
import { cn } from '@/lib/utils';

export interface StatCardProps {
  title: ReactNode;
  /** The headline figure, already formatted (`formatNaira`, `formatNumber`). */
  value: ReactNode;
  /** A delta, a breakdown, a caveat. */
  hint?: ReactNode;
  trend?: 'up' | 'down' | 'flat';
  icon?: LucideIcon;
  /** Last N points; drawn as a 2px accent line under the value. */
  sparkline?: number[];
  href?: Route;
  hrefLabel?: string;
  /** `warn` / `danger` tint the icon medallion for attention stats. */
  tone?: 'accent' | 'good' | 'warn' | 'danger';
  className?: string;
}

const TONE: Record<NonNullable<StatCardProps['tone']>, string> = {
  accent: 'bg-accent-soft text-accent',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn-ink',
  danger: 'bg-danger-soft text-danger',
};

/**
 * Dashboard stat: title, big tabular figure, hint with a trend arrow, optional sparkline,
 * optional link bar. Server-safe.
 *
 *   <StatCard title="Revenue today" value={formatNaira(184600)} hint="+₦12,400 vs yesterday" trend="up" icon={WalletIcon} sparkline={[3,5,4,8,7,9]} href="/wallet" hrefLabel="Open wallet" />
 */
export function StatCard({
  title,
  value,
  hint,
  trend,
  icon: Icon,
  sparkline,
  href,
  hrefLabel = 'View',
  tone = 'accent',
  className,
}: StatCardProps) {
  return (
    <Surface data-slot="stat-card" className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-meta">{title}</p>
        {Icon && (
          <span
            aria-hidden
            className={cn('rounded-control grid size-9 shrink-0 place-items-center', TONE[tone])}
          >
            <Icon className="size-[18px]" />
          </span>
        )}
      </div>
      <p className="text-[26px] font-bold tabular-nums leading-none tracking-[-0.02em] lg:text-[28px]">
        {value}
      </p>
      {sparkline && sparkline.length > 1 && <Sparkline data={sparkline} />}
      {hint && (
        <p className="text-meta flex items-start gap-1">
          {trend === 'up' && (
            <TrendingUpIcon className="text-good size-3.5 shrink-0" aria-label="Up" />
          )}
          {trend === 'down' && (
            <TrendingDownIcon className="text-danger size-3.5 shrink-0" aria-label="Down" />
          )}
          <span className="line-clamp-2 min-w-0">{hint}</span>
        </p>
      )}
      {href && (
        <Link
          href={href}
          className="text-accent mt-auto inline-flex items-center gap-1 self-start pt-1 text-[13px] font-semibold transition-colors hover:underline"
        >
          {hrefLabel}
          <ArrowRightIcon className="size-3.5" />
        </Link>
      )}
    </Surface>
  );
}

/** A tiny accent line — no axes, no dots, just the shape of the last few days. */
export function Sparkline({ data, className }: { data: number[]; className?: string }) {
  const w = 120;
  const h = 28;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const step = w / (data.length - 1);
  const points = data.map(
    (v, i) => `${(i * step).toFixed(1)},${(h - 2 - ((v - min) / range) * (h - 4)).toFixed(1)}`,
  );
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={cn('h-7 w-full max-w-[160px]', className)}
      preserveAspectRatio="none"
      aria-hidden
    >
      <polyline
        points={points.join(' ')}
        fill="none"
        className="stroke-accent"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
