import Link from 'next/link';
import type { Route } from 'next';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface StatCardProps {
  /** Top-left title */
  title: string;
  /** The headline figure */
  value: string;
  /** Small line under the value — a delta, a breakdown, a caveat */
  hint?: string;
  /** Optional trend arrow colouring the hint's leading icon (text stays muted) */
  trend?: 'up' | 'down';
  /** Right-aligned icon, rendered at title weight in a muted well */
  icon: LucideIcon;
  /** Bottom link to the page this stat drills into */
  href: Route;
  hrefLabel: string;
  className?: string;
}

/**
 * Dashboard stat widget.
 *
 *   ┌────────────────────────────────┐
 *   │ Title                    [ico] │  title top-left, icon right at title weight
 *   │ ₦184,600                       │  value
 *   │ ↗ +₦12,400 vs yesterday        │  hint (optional trend arrow)
 *   ├────────────────────────────────┤
 *   │ View payments →                │  link to the page
 *   └────────────────────────────────┘
 */
export function StatCard({
  title,
  value,
  hint,
  trend,
  icon: Icon,
  href,
  hrefLabel,
  className,
}: StatCardProps) {
  return (
    <Card className={cn('gap-0 py-0', className)}>
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground"
          >
            <Icon className="size-4 stroke-[2.25]" />
          </span>
        </div>
        <div>
          <p className="text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
          {hint && (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              {trend === 'up' && <TrendingUp className="size-3.5 text-emerald-600" />}
              {trend === 'down' && <TrendingDown className="size-3.5 text-red-600" />}
              <span>{hint}</span>
            </p>
          )}
        </div>
      </div>
      <Link
        href={href}
        className="flex items-center justify-between border-t px-5 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
      >
        {hrefLabel}
        <ArrowRight className="size-3.5" />
      </Link>
    </Card>
  );
}
