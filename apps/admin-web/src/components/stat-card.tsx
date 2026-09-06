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
  /** Icon for the stat, vertically centred on the right */
  icon: LucideIcon;
  /** Bottom link bar to the page this stat drills into */
  href: Route;
  hrefLabel: string;
  className?: string;
}

/**
 * Dashboard stat widget. AdminLTE "small box" anatomy in shadcn neutral —
 * the arrangement, not the coloured boxes:
 *
 *   ┌────────────────────────────────┐
 *   │ Title                          │
 *   │ ₦184,600               [icon]  │  text block left, icon centred right
 *   │ ↗ +₦12,400 vs yesterday        │
 *   ├────────────────────────────────┤
 *   │         View payments →        │  full-width link bar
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
    <Card className={cn('gap-0 overflow-hidden py-0', className)}>
      <div className="flex items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <p className="text-foreground text-sm font-medium">{title}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
          {hint && (
            <p className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
              {trend === 'up' && <TrendingUp className="size-3.5 shrink-0 text-emerald-600" />}
              {trend === 'down' && <TrendingDown className="size-3.5 shrink-0 text-red-600" />}
              <span className="min-w-0 truncate">{hint}</span>
            </p>
          )}
        </div>
        <span
          aria-hidden
          className="bg-muted text-foreground grid size-12 shrink-0 place-items-center rounded-xl"
        >
          <Icon className="size-6 stroke-[2.25]" />
        </span>
      </div>
      <Link
        href={href}
        className="bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center gap-1.5 border-t px-5 py-2 text-xs font-medium transition-colors"
      >
        {hrefLabel}
        <ArrowRight className="size-3.5" />
      </Link>
    </Card>
  );
}
