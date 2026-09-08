'use client';

import * as React from 'react';
import { CalendarClockIcon, PauseIcon, PlayIcon, PlusIcon, XIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  billingModeLabel,
  billingStatusMeta,
  feeSourceLabel,
} from '@/components/vendor-admin/_lib/labels';
import { clearVendorBillingOverride, setVendorSubscription } from '../_lib/actions';
import type { PlanOption, VendorBillingRow, VendorPaymentRow } from '../_lib/queries';
import { AssignSubscriptionDialog } from './assign-subscription-dialog';
import { BillingOverrideDialog } from './billing-override-dialog';
import { ExtendSubscriptionDialog } from './extend-subscription-dialog';

export interface VendorBillingTabProps {
  vendorId: string;
  vendorName: string;
  billing: VendorBillingRow | null;
  plans: PlanOption[];
  payments: VendorPaymentRow[];
}

export function VendorBillingTab({
  vendorId,
  vendorName,
  billing,
  plans,
  payments,
}: VendorBillingTabProps) {
  const [overrideOpen, setOverrideOpen] = React.useState(false);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [extendOpen, setExtendOpen] = React.useState(false);
  const [clearingOverride, setClearingOverride] = React.useState(false);
  const [statusTarget, setStatusTarget] = React.useState<'suspended' | 'active' | null>(null);

  if (!billing) {
    return (
      <EmptyState
        icon={CalendarClockIcon}
        title="No billing state"
        description="admin_vendor_billing did not return a row for this vendor."
      />
    );
  }

  const status = billingStatusMeta(billing.status);
  const hasOverride = Boolean(billing.override_mode);
  const hasSubscription = Boolean(billing.subscription_id);

  return (
    <div className="flex flex-col gap-6">
      {billing.lapsed && (
        <Alert variant="destructive">
          <AlertTitle>Subscription lapsed</AlertTitle>
          <AlertDescription>
            Plan-gated features are locked for this vendor
            {billing.grace_ends_at ? (
              <>
                {' '}
                (grace ended <RelativeTime value={billing.grace_ends_at} />)
              </>
            ) : null}
            .
          </AlertDescription>
        </Alert>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Resolved billing state</h3>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setOverrideOpen(true)}>
              {hasOverride ? 'Change override' : 'Set override'}
            </Button>
            {hasOverride && (
              <Button size="sm" variant="ghost" onClick={() => setClearingOverride(true)}>
                <XIcon /> Clear override
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setAssignOpen(true)}>
              <PlusIcon /> {hasSubscription ? 'Replace subscription' : 'Assign subscription'}
            </Button>
            {hasSubscription && (
              <Button size="sm" variant="outline" onClick={() => setExtendOpen(true)}>
                <CalendarClockIcon /> Extend
              </Button>
            )}
            {hasSubscription && billing.status !== 'suspended' && (
              <Button size="sm" variant="outline" onClick={() => setStatusTarget('suspended')}>
                <PauseIcon /> Suspend
              </Button>
            )}
            {hasSubscription && billing.status === 'suspended' && (
              <Button size="sm" variant="outline" onClick={() => setStatusTarget('active')}>
                <PlayIcon /> Reactivate
              </Button>
            )}
          </div>
        </div>

        <DetailList columns={3}>
          <DetailItem label="Mode">{billingModeLabel(billing.mode)}</DetailItem>
          <DetailItem label="Status">
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          </DetailItem>
          <DetailItem label="Plan">
            {billing.plan_name ? `${billing.plan_name} (${billing.plan_code})` : '—'}
          </DetailItem>
          <DetailItem label="Fee" hint={feeSourceLabel(billing.fee_source)}>
            {billing.fee_pct != null ? `${billing.fee_pct}%` : '—'}
          </DetailItem>
          <DetailItem label="Current period">
            {billing.current_period_start ? (
              <>
                <RelativeTime value={billing.current_period_start} /> →{' '}
                <RelativeTime value={billing.current_period_end} />
              </>
            ) : (
              '—'
            )}
          </DetailItem>
          <DetailItem label="Days left">{billing.days_left ?? '—'}</DetailItem>
          <DetailItem label="Cancel at period end">
            {billing.cancel_at_period_end ? 'Yes' : 'No'}
          </DetailItem>
          <DetailItem label="In grace">{billing.in_grace ? 'Yes' : 'No'}</DetailItem>
          <DetailItem label="Exempt">{billing.exempt ? 'Yes' : 'No'}</DetailItem>
        </DetailList>

        {hasOverride && (
          <DetailList columns={3} className="bg-muted/30 rounded-lg border p-3">
            <DetailItem label="Override mode">{billingModeLabel(billing.override_mode)}</DetailItem>
            <DetailItem label="Override fee">
              {billing.override_fee_pct != null ? `${billing.override_fee_pct}%` : '—'}
            </DetailItem>
            <DetailItem label="Set by">
              {billing.override_set_by_name ?? '—'}
              {billing.override_set_at && (
                <>
                  {' · '}
                  <RelativeTime value={billing.override_set_at} />
                </>
              )}
            </DetailItem>
            {billing.override_note && (
              <DetailItem label="Note" span>
                {billing.override_note}
              </DetailItem>
            )}
          </DetailList>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Payment history</h3>
        {payments.length === 0 ? (
          <EmptyState
            icon={CalendarClockIcon}
            title="No payments yet"
            description="Subscription payments for this vendor appear here."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">Status</TableHead>
                  <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                  <TableHead className="bg-muted/40">Plan</TableHead>
                  <TableHead className="bg-muted/40">Provider</TableHead>
                  <TableHead className="bg-muted/40">Period</TableHead>
                  <TableHead className="bg-muted/40">Paid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <StatusBadge tone={p.status === 'paid' ? 'success' : 'outline'}>
                        {p.status}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money kobo={p.amount_kobo} mono />
                    </TableCell>
                    <TableCell className="text-xs">{p.plan_name ?? p.plan_code ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">
                      {p.provider}
                      <div className="truncate">{p.provider_ref}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {p.period_start ? (
                        <>
                          <RelativeTime value={p.period_start} refreshMs={0} /> →{' '}
                          <RelativeTime value={p.period_end} refreshMs={0} />
                        </>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      <RelativeTime value={p.paid_at} fallback="Not yet" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <BillingOverrideDialog
        vendorId={vendorId}
        vendorName={vendorName}
        billing={billing}
        plans={plans}
        open={overrideOpen}
        onOpenChange={setOverrideOpen}
      />
      <AssignSubscriptionDialog
        vendorId={vendorId}
        vendorName={vendorName}
        billing={billing}
        plans={plans}
        open={assignOpen}
        onOpenChange={setAssignOpen}
      />
      <ExtendSubscriptionDialog
        vendorId={vendorId}
        vendorName={vendorName}
        open={extendOpen}
        onOpenChange={setExtendOpen}
      />

      <ConfirmDialog
        open={clearingOverride}
        onOpenChange={setClearingOverride}
        title={`Clear the billing override for ${vendorName}?`}
        description="Billing reverts to whatever the subscription or platform default resolves to."
        confirmLabel="Clear override"
        onConfirm={() => clearVendorBillingOverride({ vendorId })}
        successToast={{ title: 'Billing override cleared' }}
      />

      <ConfirmDialog
        open={statusTarget !== null}
        onOpenChange={(o) => !o && setStatusTarget(null)}
        variant={statusTarget === 'suspended' ? 'destructive' : 'default'}
        title={
          statusTarget === 'suspended'
            ? `Suspend ${vendorName}'s subscription?`
            : `Reactivate ${vendorName}'s subscription?`
        }
        description={
          statusTarget === 'suspended'
            ? 'Plan-gated features lock immediately. The vendor keeps their plan assignment.'
            : 'Restores the plan to active status.'
        }
        confirmLabel={statusTarget === 'suspended' ? 'Suspend' : 'Reactivate'}
        onConfirm={() =>
          setVendorSubscription({
            vendorId,
            planId: billing.plan_id ?? '',
            status: statusTarget ?? 'active',
          })
        }
        successToast={{
          title:
            statusTarget === 'suspended' ? 'Subscription suspended' : 'Subscription reactivated',
        }}
      />
    </div>
  );
}
