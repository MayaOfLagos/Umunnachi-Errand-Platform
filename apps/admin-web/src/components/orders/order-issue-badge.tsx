'use client';

import { TriangleAlertIcon } from 'lucide-react';
import { StatusBadge } from '@/components/admin/status-badge';
import { useOrderThresholds } from './order-thresholds';
import { ORDER_ISSUE_LABEL, orderIssueHint, type OrderIssue } from './types';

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
 *
 * The timings in the tooltip come from the settings the view itself reads
 * (`OrderThresholdsProvider`), never from a number written here. Outside a
 * provider the tooltip names the rule rather than a figure.
 */
export function OrderIssueBadge({ issue, hideWhenNone = false }: OrderIssueBadgeProps) {
  const thresholds = useOrderThresholds();
  if (!issue) {
    return hideWhenNone ? null : <span className="text-muted-foreground text-xs">—</span>;
  }
  const known = issue in ORDER_ISSUE_LABEL ? (issue as OrderIssue) : null;
  return (
    <StatusBadge
      tone={known ? TONE[known] : 'warning'}
      title={known ? orderIssueHint(known, thresholds) : undefined}
    >
      <TriangleAlertIcon aria-hidden className="size-3" />
      {known ? ORDER_ISSUE_LABEL[known] : issue}
    </StatusBadge>
  );
}
