'use client';

/**
 * The only write path for a feature flag.
 *
 * `admin_settings.features.*` is the source of truth for on/off; the
 * `feature_flags` table is the rollout layer (percentage, targeting rules) and
 * `admin_set_feature_flag` writes both in one transaction, so the two can never
 * disagree. That is why /settings shows these keys read-only and points here.
 *
 * Flags that hide something customers can see today confirm before switching;
 * the rest flip straight from the Switch.
 */

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ExternalLinkIcon, PowerOffIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { ItemGroup } from '@/components/ui/item';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { metaFor } from '@/components/settings/key-meta';
import { setFeatureFlag } from '../../settings/_lib/actions';
import type { FeatureFlagRow } from '../../settings/_lib/queries';

/**
 * Turning these off takes something away from customers who can use it right
 * now, so they get an AlertDialog first. `diaspora_mode` is the master switch
 * for a whole ordering surface; the `*_category` flags hide a live category.
 */
const RISKY_FLAGS = new Set([
  'features.diaspora_mode',
  'features.pharmacy_category',
  'features.custom_errands',
]);

function isRisky(key: string, next: boolean): boolean {
  return next === false && RISKY_FLAGS.has(key);
}

const RISK_COPY: Record<string, string> = {
  'features.diaspora_mode':
    'Diaspora ordering disappears from every app. Orders already placed are unaffected, but nobody abroad can start a new one until this is back on.',
  'features.pharmacy_category':
    'The pharmacy category is hidden from customers and its vendors stop receiving orders. Their menus and stock are untouched.',
  'features.custom_errands':
    'Zipu m (custom errands) disappears from the customer app. Errands already running finish normally.',
};

export interface FeatureFlagListProps {
  rows: FeatureFlagRow[];
}

export function FeatureFlagList({ rows }: FeatureFlagListProps) {
  const [confirming, setConfirming] = React.useState<{ row: FeatureFlagRow; next: boolean } | null>(
    null,
  );
  const [pendingKey, setPendingKey] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();

  /**
   * The switch flips the moment it is clicked instead of waiting a second for
   * the RPC and the revalidate. React drops the optimistic value when the
   * transition ends, so a failed write snaps the switch back on its own.
   */
  const [optimisticRows, flipOptimistically] = React.useOptimistic(
    rows,
    (state: FeatureFlagRow[], patch: { key: string; enabled: boolean }) =>
      state.map((r) => (r.key === patch.key ? { ...r, enabled: patch.enabled } : r)),
  );

  const apply = React.useCallback(
    (row: FeatureFlagRow, next: boolean) => {
      const label = metaFor(row.key).label;
      setPendingKey(row.key);
      startTransition(async () => {
        flipOptimistically({ key: row.key, enabled: next });
        const result = await setFeatureFlag({ key: row.key, enabled: next });
        setPendingKey(null);
        if (!result.ok) {
          toast.add({ title: 'Flag not changed', description: result.error, type: 'error' });
          return;
        }
        if (result.data.status === 'pending') {
          toast.add({
            title: 'Sent for second-admin approval',
            description: `${label} needs another admin before it changes.`,
            type: 'info',
          });
          return;
        }
        toast.add({
          title: next ? `${label} is on` : `${label} is off`,
          description: next
            ? 'Customers see it on their next app load.'
            : 'It disappears from the apps on their next load.',
          type: 'success',
        });
      });
    },
    [flipOptimistically],
  );

  const request = (row: FeatureFlagRow, next: boolean) => {
    if (isRisky(row.key, next)) setConfirming({ row, next });
    else apply(row, next);
  };

  return (
    <>
      <ItemGroup className="gap-2">
        {optimisticRows.map((row) => {
          const meta = metaFor(row.key);
          const enabled = row.enabled === true;
          const pending = Boolean(row.pending_id);
          return (
            <Item
              key={row.key}
              variant="outline"
              className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <ItemContent className="min-w-0">
                <ItemTitle className="flex flex-wrap items-center gap-1.5">
                  {meta.label}
                  <StatusBadge tone={enabled ? 'success' : 'secondary'}>
                    {enabled ? 'On' : 'Off'}
                  </StatusBadge>
                  {row.is_public && (
                    <Badge variant="secondary" className="font-normal">
                      Public
                    </Badge>
                  )}
                  {RISKY_FLAGS.has(row.key) && (
                    <Badge variant="outline" className="gap-1 font-normal">
                      <PowerOffIcon className="size-3" />
                      Confirms before off
                    </Badge>
                  )}
                  {pending && (
                    <StatusBadge tone="warning" className="font-normal">
                      Awaiting approval
                    </StatusBadge>
                  )}
                </ItemTitle>
                <ItemDescription className="text-pretty">
                  {row.description ?? 'No description recorded for this flag.'}
                </ItemDescription>
                <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                  <Link
                    href={`/settings?tab=features#${row.key}` as Route}
                    className="hover:text-foreground inline-flex items-center gap-1 font-mono underline-offset-4 hover:underline"
                  >
                    {row.key}
                    <ExternalLinkIcon className="size-3" aria-hidden />
                  </Link>
                  <span>
                    {row.updated_by_name ? `Changed by ${row.updated_by_name} ` : 'Last changed '}
                    <RelativeTime value={row.updated_at} />
                  </span>
                  {row.rollout_percentage !== null && (
                    <span>Rollout {row.rollout_percentage}%</span>
                  )}
                </div>
              </ItemContent>

              <ItemActions className="shrink-0 self-start sm:self-center">
                <Switch
                  checked={enabled}
                  disabled={pendingKey === row.key}
                  aria-label={`${meta.label} — currently ${enabled ? 'on' : 'off'}`}
                  onCheckedChange={(next) => request(row, next)}
                />
              </ItemActions>
            </Item>
          );
        })}
      </ItemGroup>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        variant="destructive"
        title={confirming ? `Turn off ${metaFor(confirming.row.key).label}?` : 'Turn this off?'}
        description={
          confirming
            ? (RISK_COPY[confirming.row.key] ??
              'This hides a feature customers can use right now. Turning it back on is instant.')
            : undefined
        }
        confirmLabel="Turn it off"
        onConfirm={async () => {
          if (!confirming) return;
          // ConfirmDialog runs this inside a transition, so the optimistic flip holds.
          flipOptimistically({ key: confirming.row.key, enabled: false });
          return setFeatureFlag({ key: confirming.row.key, enabled: false });
        }}
        successToast={(data) => {
          const status = (data as { status?: string } | undefined)?.status;
          return status === 'pending'
            ? {
                title: 'Sent for second-admin approval',
                description: 'The flag has not changed yet.',
              }
            : {
                title: 'Flag turned off',
                description: 'It disappears from the apps on their next load.',
              };
        }}
      />
    </>
  );
}
