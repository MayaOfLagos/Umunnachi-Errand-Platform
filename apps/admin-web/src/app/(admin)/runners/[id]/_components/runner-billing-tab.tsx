'use client';

import * as React from 'react';
import { CalendarClockIcon, PauseIcon, PlayIcon, PlusIcon, XIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { InfoHint } from '@/components/admin/info-hint';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  billingStatusMeta,
  featureLabel,
  feeSourceLabel,
} from '@/components/vendor-admin/_lib/labels';
import type { BillingFeature } from '@/components/vendor-admin/_lib/features-server';
import { formatNaira } from '@/lib/format';
import { formatPct } from '@/components/money/ledger-labels';
import {
  clearRunnerBillingOverride,
  setRunnerFeature,
  setRunnerSubscription,
} from '../_lib/money-actions';
import type {
  RunnerFeatureOverride,
  RunnerMoneyRow,
  RunnerPlanFeatures,
  RunnerPlanOption,
  RunnerSubscriptionPayment,
} from '../_lib/queries';
import {
  RunnerAssignPlanDialog,
  RunnerBillingOverrideDialog,
  RunnerExtendPlanDialog,
} from './runner-billing-dialogs';

export interface RunnerBillingTabProps {
  runnerId: string;
  runnerName: string;
  money: RunnerMoneyRow | null;
  plans: RunnerPlanOption[];
  payments: RunnerSubscriptionPayment[];
  planFeatures: RunnerPlanFeatures | null;
  overrides: RunnerFeatureOverride[];
  /** The rider feature keys the platform really enforces (`admin_billing_features`). */
  features: readonly BillingFeature[];
}

/** The runner mirror of the vendor Billing tab: resolved rate, plan, override. */
export function RunnerBillingTab({
  runnerId,
  runnerName,
  money,
  plans,
  payments,
  planFeatures,
  overrides,
  features,
}: RunnerBillingTabProps) {
  const [overrideOpen, setOverrideOpen] = React.useState(false);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [extendOpen, setExtendOpen] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [statusTarget, setStatusTarget] = React.useState<'suspended' | 'active' | null>(null);

  if (!money) {
    return (
      <EmptyState
        icon={CalendarClockIcon}
        title="No billing state"
        description="admin_runner_money did not return a row for this rider."
      />
    );
  }

  const status = billingStatusMeta(money.billing_status);
  const hasOverride = Boolean(
    money.override_mode || money.override_fee_pct != null || money.override_plan_id,
  );
  const hasSubscription = Boolean(money.subscription_id);
  const overrideByFeature = new Map(overrides.map((o) => [o.feature, o]));
  const inPlan = new Set(planFeatures?.plan_features ?? []);

  return (
    <div className="flex flex-col gap-6">
      {money.lapsed && (
        <Alert variant="destructive">
          <AlertTitle>Subscription lapsed</AlertTitle>
          <AlertDescription>
            Plan features are locked and the commission rate has gone back to the platform default —
            never to zero
            {money.grace_ends_at ? (
              <>
                {' '}
                (grace ended <RelativeTime value={money.grace_ends_at} />)
              </>
            ) : null}
            .
          </AlertDescription>
        </Alert>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-medium">What this rider pays Errand</h3>
            <InfoHint label="About the resolved rate">
              The one answer settlement will use on their next delivery, from{' '}
              <code className="font-mono text-xs">runner_commission_resolve</code>. The ladder is:
              an exemption, then a custom percentage, then their plan, then the platform default. A
              lapsed plan falls back to the default, never to zero.
            </InfoHint>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setOverrideOpen(true)}>
              {hasOverride ? 'Change override' : 'Set override'}
            </Button>
            {hasOverride && (
              <Button size="sm" variant="ghost" onClick={() => setClearing(true)}>
                <XIcon /> Clear override
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setAssignOpen(true)}>
              <PlusIcon /> {hasSubscription ? 'Replace plan' : 'Assign plan'}
            </Button>
            {hasSubscription && (
              <Button size="sm" variant="outline" onClick={() => setExtendOpen(true)}>
                <CalendarClockIcon /> Extend
              </Button>
            )}
            {hasSubscription && money.billing_status !== 'suspended' && (
              <Button size="sm" variant="outline" onClick={() => setStatusTarget('suspended')}>
                <PauseIcon /> Suspend
              </Button>
            )}
            {hasSubscription && money.billing_status === 'suspended' && (
              <Button size="sm" variant="outline" onClick={() => setStatusTarget('active')}>
                <PlayIcon /> Reactivate
              </Button>
            )}
          </div>
        </div>

        <DetailList columns={3}>
          <DetailItem label="Commission" hint={feeSourceLabel(money.fee_source)}>
            <span className="text-base font-semibold tabular-nums">
              {formatPct(money.fee_pct, 2)}
            </span>
          </DetailItem>
          <DetailItem label="Capped at" hint="Most Errand takes from one trip">
            {money.cap_kobo != null ? <Money kobo={money.cap_kobo} /> : 'No cap'}
          </DetailItem>
          <DetailItem label="Status">
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          </DetailItem>
          <DetailItem label="Plan">
            {money.plan_name ? `${money.plan_name} (${money.plan_code})` : 'None'}
          </DetailItem>
          <DetailItem label="Plan price">
            {money.plan_id ? (
              <>
                <Money kobo={money.plan_price_kobo} /> /{money.plan_interval}
              </>
            ) : (
              '—'
            )}
          </DetailItem>
          <DetailItem label="Payout speed">
            {(money.plan_payout_speed ?? 'next_day').replace('_', ' ')}
            {(money.plan_payout_fee_kobo ?? 0) > 0 && (
              <span className="text-muted-foreground">
                {' '}
                · {formatNaira(money.plan_payout_fee_kobo)} instant
              </span>
            )}
          </DetailItem>
          <DetailItem label="Current period">
            {money.current_period_start ? (
              <>
                <RelativeTime value={money.current_period_start} /> →{' '}
                <RelativeTime value={money.current_period_end} />
              </>
            ) : (
              '—'
            )}
          </DetailItem>
          <DetailItem label="Days left">{money.days_left ?? '—'}</DetailItem>
          <DetailItem label="Dispatch boost" hint="Only within the same band and grade (ADR-004)">
            {money.plan_dispatch_boost ?? 0}
          </DetailItem>
          <DetailItem label="In grace">{money.in_grace ? 'Yes' : 'No'}</DetailItem>
          <DetailItem label="Exempt">{money.exempt ? 'Yes' : 'No'}</DetailItem>
          <DetailItem label="Set by">{money.subscription_source ?? '—'}</DetailItem>
        </DetailList>

        {hasOverride && (
          <DetailList columns={3} className="bg-muted/30 rounded-lg border p-3">
            <DetailItem label="Override mode">{money.override_mode ?? '—'}</DetailItem>
            <DetailItem label="Override rate">
              {money.override_fee_pct != null ? formatPct(money.override_fee_pct, 2) : '—'}
            </DetailItem>
            <DetailItem label="Override cap">
              {money.override_max_kobo != null ? <Money kobo={money.override_max_kobo} /> : '—'}
            </DetailItem>
            <DetailItem label="Set by">
              {money.override_set_by_name ?? '—'}
              {money.override_set_at && (
                <>
                  {' · '}
                  <RelativeTime value={money.override_set_at} />
                </>
              )}
            </DetailItem>
            {money.override_note && (
              <DetailItem label="Reason" span>
                {money.override_note}
              </DetailItem>
            )}
          </DetailList>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-medium">Features</h3>
          <InfoHint label="About runner features">
            What this rider&rsquo;s plan unlocks, and anything an admin has switched by hand. Trips,
            wallet, payouts, ratings and notifications are never gated at any tier — switching one
            off here does nothing, by design.
          </InfoHint>
        </div>
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Feature</TableHead>
                <TableHead className="bg-muted/40">Plan</TableHead>
                <TableHead className="bg-muted/40 w-72 text-right">Admin override</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {features.map((feature) => {
                const f = feature.key;
                const ov = overrideByFeature.get(f);
                const never = feature.never_gated;
                const included = inPlan.has(f);
                return (
                  <TableRow key={f}>
                    <TableCell className="font-medium">
                      {featureLabel(f)}
                      {!feature.in_use && !never && (
                        <span className="text-muted-foreground block text-xs font-normal">
                          Nothing reads this key yet
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {never ? (
                        <Badge variant="secondary" className="font-normal">
                          Always on
                        </Badge>
                      ) : planFeatures?.lapsed && included ? (
                        <Badge variant="outline" className="font-normal">
                          Locked &mdash; plan lapsed
                        </Badge>
                      ) : included ? (
                        <span className="text-muted-foreground text-xs">
                          In {planFeatures?.plan_name ?? money.plan_name ?? 'their plan'}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-xs">Not in their plan</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <FeatureControl
                        runnerId={runnerId}
                        feature={f}
                        override={ov ?? null}
                        disabled={never || !feature.in_use}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Plan payments</h3>
        {payments.length === 0 ? (
          <EmptyState
            icon={CalendarClockIcon}
            title="No plan payments"
            description="This rider has never paid for a plan."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">Status</TableHead>
                  <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                  <TableHead className="bg-muted/40">Plan</TableHead>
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

      <RunnerBillingOverrideDialog
        runnerId={runnerId}
        runnerName={runnerName}
        money={money}
        plans={plans}
        open={overrideOpen}
        onOpenChange={setOverrideOpen}
      />
      <RunnerAssignPlanDialog
        runnerId={runnerId}
        runnerName={runnerName}
        money={money}
        plans={plans}
        open={assignOpen}
        onOpenChange={setAssignOpen}
      />
      <RunnerExtendPlanDialog
        runnerId={runnerId}
        runnerName={runnerName}
        open={extendOpen}
        onOpenChange={setExtendOpen}
      />

      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title={`Clear the commission override for ${runnerName}?`}
        description="Their rate goes back to whatever their plan or the platform default resolves to, from their next delivery."
        confirmLabel="Clear override"
        onConfirm={() => clearRunnerBillingOverride({ runnerId })}
        successToast={{ title: 'Override cleared' }}
      />

      <ConfirmDialog
        open={statusTarget !== null}
        onOpenChange={(o) => !o && setStatusTarget(null)}
        variant={statusTarget === 'suspended' ? 'destructive' : 'default'}
        title={
          statusTarget === 'suspended'
            ? `Suspend ${runnerName}'s plan?`
            : `Reactivate ${runnerName}'s plan?`
        }
        description={
          statusTarget === 'suspended'
            ? 'Plan features lock immediately and their commission goes back to the platform rate. They keep the plan assignment, and payouts, trips and ratings are untouched.'
            : 'Restores the plan to active.'
        }
        confirmLabel={statusTarget === 'suspended' ? 'Suspend' : 'Reactivate'}
        onConfirm={() =>
          setRunnerSubscription({
            runnerId,
            planId: money.plan_id ?? '',
            status: statusTarget ?? 'active',
          })
        }
        successToast={{
          title: statusTarget === 'suspended' ? 'Plan suspended' : 'Plan reactivated',
        }}
      />
    </div>
  );
}

/**
 * Three states, not a two-state switch: On, Off, and Plan default (no override
 * at all). A switch cannot express the third, and the third is the one an admin
 * reaches for most \u2014 putting a rider back on whatever their plan says rather
 * than pinning them to today's answer for ever.
 */
function FeatureControl({
  runnerId,
  feature,
  override,
  disabled,
}: {
  runnerId: string;
  feature: string;
  override: RunnerFeatureOverride | null;
  disabled: boolean;
}) {
  const [pending, startTransition] = React.useTransition();

  if (disabled) {
    return <span className="text-muted-foreground text-xs">Not gated</span>;
  }

  const state: 'on' | 'off' | 'default' = override ? (override.enabled ? 'on' : 'off') : 'default';

  const apply = (next: 'on' | 'off' | 'default') =>
    startTransition(async () => {
      const r = await setRunnerFeature({
        runnerId,
        feature,
        enabled: next === 'default' ? null : next === 'on',
      });
      if (!r.ok) {
        toast.add({ title: "Couldn't change that", description: r.error, type: 'error' });
        return;
      }
      toast.add({
        title:
          next === 'default'
            ? 'Back to the plan'
            : next === 'on'
              ? 'Switched on for this rider'
              : 'Switched off for this rider',
        type: 'success',
      });
    });

  return (
    <div className="flex items-center justify-end gap-2">
      {override?.note && (
        <span className="text-muted-foreground max-w-36 truncate text-xs">{override.note}</span>
      )}
      <ButtonGroup>
        <Button
          size="xs"
          variant={state === 'on' ? 'default' : 'outline'}
          disabled={pending}
          onClick={() => apply('on')}
        >
          On
        </Button>
        <Button
          size="xs"
          variant={state === 'off' ? 'default' : 'outline'}
          disabled={pending}
          onClick={() => apply('off')}
        >
          Off
        </Button>
        <Button
          size="xs"
          variant={state === 'default' ? 'default' : 'outline'}
          disabled={pending}
          onClick={() => apply('default')}
        >
          Plan default
        </Button>
      </ButtonGroup>
    </div>
  );
}
