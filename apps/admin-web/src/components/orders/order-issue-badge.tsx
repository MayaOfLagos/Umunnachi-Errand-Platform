import { TriangleAlertIcon } from 'lucide-react';
import { StatusBadge } from '@/components/admin/status-badge';
import { ORDER_ISSUE_HINT, ORDER_ISSUE_LABEL, type OrderIssue } from './types';

const TONE: Record<OrderIssue, 'destructive' | 'warning'> = {
  disputed: 'destructive',
  no_runner: 'destructive',
  stuck_dispatch: 'warning',
  vendor_slow: 'warning',
  stale: 'warning',
};

export interface OrderIssueBadgeProps {
  issue: string | null | undefined;
  /** Render nothing instead of an em dash when there is no issue. */
  hideWhenNone?: boolean;
}

/**
 * `admin_orders.issue` as a badge with the reason in its tooltip. The view computes the
 * five literals; anything new degrades to a plain warning rather than disappearing.
 */
export function OrderIssueBadge({ issue, hideWhenNone = false }: OrderIssueBadgeProps) {
  if (!issue) {
    return hideWhenNone ? null : <span className="text-muted-foreground text-xs">—</span>;
  }
  const known = issue in ORDER_ISSUE_LABEL ? (issue as OrderIssue) : null;
  return (
    <StatusBadge
      tone={known ? TONE[known] : 'warning'}
      title={known ? ORDER_ISSUE_HINT[known] : undefined}
    >
      <TriangleAlertIcon aria-hidden className="size-3" />
      {known ? ORDER_ISSUE_LABEL[known] : issue}
    </StatusBadge>
  );
}
