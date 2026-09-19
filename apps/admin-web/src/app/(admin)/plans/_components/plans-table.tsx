'use client';

import * as React from 'react';
import { PackageIcon, PencilLineIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { featureLabel, PLAN_AUDIENCE_LABELS } from '@/components/vendor-admin/_lib/labels';
import { formatNaira, formatNumber } from '@/lib/format';
import { setPlanActive } from '../_lib/actions';
import type { PlanRow } from '../_lib/queries';
import { PlanDialog, type PlanFeatureUniverses } from './plan-dialog';

export interface PlansTableProps {
  rows: PlanRow[];
  /** Both audiences' live feature keys, and the derived dispatch-boost ceiling. */
  features: PlanFeatureUniverses;
  boostCeiling: number | null;
}

export function PlansTable({ rows, features, boostCeiling }: PlansTableProps) {
  const [editing, setEditing] = React.useState<PlanRow | null | undefined>(undefined);
  const [deactivating, setDeactivating] = React.useState<PlanRow | null>(null);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={PackageIcon}
        title="No plans yet"
        description="Create the first subscription plan a vendor or a rider can be put on."
      />
    );
  }

  return (
    <>
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="bg-muted/40">Plan</TableHead>
              <TableHead className="bg-muted/40">Sold to</TableHead>
              <TableHead className="bg-muted/40 text-right">Price</TableHead>
              <TableHead className="bg-muted/40">Features</TableHead>
              <TableHead className="bg-muted/40 text-right">Commission</TableHead>
              <TableHead className="bg-muted/40">Runner terms</TableHead>
              <TableHead className="bg-muted/40 text-right">Subscribers</TableHead>
              <TableHead className="bg-muted/40">Active</TableHead>
              <TableHead className="bg-muted/40 w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <div className="min-w-0">
                    <div className="font-medium">{row.name}</div>
                    <div className="text-muted-foreground font-mono text-xs">{row.code}</div>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="font-normal">
                    {PLAN_AUDIENCE_LABELS[row.audience ?? 'vendor'] ?? row.audience}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Money kobo={row.price_kobo} mono />
                  <div className="text-muted-foreground text-xs">/{row.interval}</div>
                </TableCell>
                <TableCell>
                  <div className="flex max-w-xs flex-wrap gap-1">
                    {(row.features ?? []).length === 0 ? (
                      <span className="text-muted-foreground text-xs">None</span>
                    ) : (
                      (row.features ?? []).map((f) => (
                        <Badge key={f} variant="secondary" className="font-normal">
                          {featureLabel(f)}
                        </Badge>
                      ))
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right font-mono text-xs tabular-nums">
                  {row.commission_pct != null ? `${row.commission_pct}%` : '—'}
                  {row.audience === 'runner' && row.commission_max_kobo != null && (
                    <div className="text-muted-foreground">
                      capped {formatNaira(row.commission_max_kobo)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-xs">
                  {row.audience === 'runner' ? (
                    <div className="text-muted-foreground flex flex-col">
                      <span>{(row.payout_speed ?? 'next_day').replace('_', ' ')} payouts</span>
                      <span>
                        {(row.payout_fee_kobo ?? 0) > 0
                          ? `${formatNaira(row.payout_fee_kobo)} instant fee`
                          : 'no instant fee'}{' '}
                        · boost {row.dispatch_boost ?? 0}
                      </span>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">&mdash;</span>
                  )}
                </TableCell>
                <TableCell className="text-right font-mono text-xs tabular-nums">
                  {formatNumber(row.subscribers_live)}
                  <div className="text-muted-foreground">
                    of {formatNumber(row.subscribers_ever)} ever
                  </div>
                </TableCell>
                <TableCell>
                  <PlanActiveSwitch row={row} onDeactivateRequest={() => setDeactivating(row)} />
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit ${row.name}`}
                    onClick={() => setEditing(row)}
                  >
                    <PencilLineIcon />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <PlanDialog
        key={editing?.id ?? 'none'}
        plan={editing}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
        features={features}
        boostCeiling={boostCeiling}
      />

      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(o) => !o && setDeactivating(null)}
        title={deactivating ? `Deactivate ${deactivating.name}?` : 'Deactivate plan?'}
        description={
          deactivating
            ? `${formatNumber(deactivating.subscribers_live)} ${deactivating.audience === 'runner' ? 'rider' : 'vendor'}${deactivating.subscribers_live === 1 ? '' : 's'} currently on this plan stay on it until they change plans or it lapses. It just disappears from what new ${deactivating.audience === 'runner' ? 'riders' : 'vendors'} can be assigned.`
            : undefined
        }
        confirmLabel="Deactivate"
        onConfirm={() => setPlanActive({ id: deactivating?.id ?? '', active: false })}
        successToast={{ title: 'Plan deactivated' }}
      />
    </>
  );
}

function PlanActiveSwitch({
  row,
  onDeactivateRequest,
}: {
  row: PlanRow;
  onDeactivateRequest: () => void;
}) {
  const [pending, startTransition] = React.useTransition();
  const [checked, setChecked] = React.useState(row.is_active ?? false);

  React.useEffect(() => setChecked(row.is_active ?? false), [row.is_active]);

  const onCheckedChange = (next: boolean) => {
    if (!next) {
      onDeactivateRequest();
      return;
    }
    setChecked(true);
    startTransition(async () => {
      const result = await setPlanActive({ id: row.id ?? '', active: true });
      if (!result.ok) {
        setChecked(false);
        toast.add({ title: "Couldn't activate", description: result.error, type: 'error' });
        return;
      }
      toast.add({ title: 'Plan activated', description: row.name ?? undefined, type: 'success' });
    });
  };

  return (
    <Switch
      checked={checked}
      disabled={pending}
      onCheckedChange={onCheckedChange}
      aria-label={checked ? `Deactivate ${row.name}` : `Activate ${row.name}`}
    />
  );
}
