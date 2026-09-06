import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface StatTileProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'destructive';
  className?: string;
}

const TONE_CLASS: Record<NonNullable<StatTileProps['tone']>, string> = {
  default: 'text-foreground',
  success: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  destructive: 'text-destructive',
};

/** One number in a `StatStrip` — a filtered count or total, not a full KPI card. */
export function StatTile({ label, value, hint, tone = 'default', className }: StatTileProps) {
  return (
    <Card size="sm" className={cn('min-w-36 flex-1', className)}>
      <CardContent className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{label}</span>
        <span className={cn('text-2xl font-semibold tabular-nums', TONE_CLASS[tone])}>{value}</span>
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </CardContent>
    </Card>
  );
}

/** Row of `StatTile`s above a `DataTable` — /notifications' sent/delivered/failed strip, /referrals' summary cards. */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap gap-3', className)}>{children}</div>;
}
