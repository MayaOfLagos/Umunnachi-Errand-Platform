'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { formatNaira } from '@/lib/format';
import {
  extendRunnerSubscription,
  setRunnerBillingOverride,
  setRunnerSubscription,
} from '../_lib/money-actions';
import type { RunnerMoneyRow, RunnerPlanOption } from '../_lib/queries';

/**
 * `runner_billing_overrides.mode` allows exactly these three — there is no
 * `custom_pct` on the runner side. A custom percentage is `platform_pct` with a
 * fee filled in, which is how `runner_commission_resolve` reads it.
 */
type Mode = 'platform_pct' | 'subscription' | 'exempt';

const MODE_LABELS: Record<Mode, string> = {
  platform_pct: 'Platform rate, or a custom one',
  subscription: 'Force a plan',
  exempt: 'Exempt — Errand takes nothing',
};

export interface RunnerBillingDialogProps {
  runnerId: string;
  runnerName: string;
  money: RunnerMoneyRow | null;
  plans: RunnerPlanOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RunnerBillingOverrideDialog({
  runnerId,
  runnerName,
  money,
  plans,
  open,
  onOpenChange,
}: RunnerBillingDialogProps) {
  const [mode, setMode] = React.useState<Mode>('platform_pct');
  const [planId, setPlanId] = React.useState('');
  const [feePct, setFeePct] = React.useState('');
  const [capNaira, setCapNaira] = React.useState('');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!open) return;
    setMode((money?.override_mode as Mode) ?? 'platform_pct');
    setPlanId(money?.override_plan_id ?? '');
    setFeePct(money?.override_fee_pct != null ? String(money.override_fee_pct) : '');
    setCapNaira(money?.override_max_kobo != null ? String(money.override_max_kobo / 100) : '');
    setNote(money?.override_note ?? '');
    setError(null);
  }, [open, money]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'subscription' && !planId) {
      setError('Pick the plan this rider should be held on.');
      return;
    }
    if (mode === 'exempt' && note.trim().length < 3) {
      setError('An exemption means this rider pays Errand nothing. Say why.');
      return;
    }
    if (mode === 'platform_pct' && feePct.trim() !== '' && Number.isNaN(Number(feePct))) {
      setError('The rate must be a number between 0 and 100.');
      return;
    }
    startTransition(async () => {
      const result = await setRunnerBillingOverride({
        runnerId,
        mode,
        customFeePct: mode === 'platform_pct' && feePct.trim() !== '' ? Number(feePct) : undefined,
        customMaxKobo:
          mode === 'platform_pct' && capNaira.trim() !== ''
            ? Math.round(Number(capNaira) * 100)
            : undefined,
        planId: mode === 'subscription' ? planId : undefined,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: "Couldn't set the override", description: result.error, type: 'error' });
        return;
      }
      toast.add({ title: 'Commission override set', description: runnerName, type: 'success' });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Commission override</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            What {runnerName} pays Errand on each trip, from their next delivery until it is
            cleared. It beats their plan and the platform default.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="runner-override-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="runner-override-mode">Mode</FieldLabel>
                <Select
                  value={mode}
                  onValueChange={(v) => setMode(v as Mode)}
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="runner-override-mode" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(MODE_LABELS) as Mode[]).map((m) => (
                      <SelectItem key={m} value={m}>
                        {MODE_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              {mode === 'platform_pct' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="runner-override-pct">Rate %</FieldLabel>
                    <Input
                      id="runner-override-pct"
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      inputMode="decimal"
                      placeholder="Leave blank for the platform rate"
                      value={feePct}
                      disabled={isSubmitting}
                      onChange={(e) => setFeePct(e.target.value)}
                    />
                    <FieldDescription>Blank falls back to the platform default.</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="runner-override-cap">Cap ₦</FieldLabel>
                    <Input
                      id="runner-override-cap"
                      type="number"
                      min={0}
                      step="1"
                      inputMode="decimal"
                      placeholder="Platform cap"
                      value={capNaira}
                      disabled={isSubmitting}
                      onChange={(e) => setCapNaira(e.target.value)}
                    />
                    <FieldDescription>Most Errand may take from one trip.</FieldDescription>
                  </Field>
                </div>
              )}

              {mode === 'subscription' && (
                <Field>
                  <FieldLabel htmlFor="runner-override-plan">Plan</FieldLabel>
                  <Select value={planId} onValueChange={setPlanId} disabled={isSubmitting}>
                    <SelectTrigger id="runner-override-plan" className="w-full">
                      <SelectValue placeholder="Pick a runner plan" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} · {p.commission_pct ?? 0}%
                          {p.commission_max_kobo != null
                            ? ` capped ${formatNaira(p.commission_max_kobo)}`
                            : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Only runner plans are listed — a vendor plan is refused by the database.
                  </FieldDescription>
                </Field>
              )}

              {mode === 'exempt' && (
                <FieldDescription>
                  Errand takes 0% of every trip this rider makes, with no cap, until you clear this.
                </FieldDescription>
              )}

              <Field>
                <FieldLabel htmlFor="runner-override-note">
                  Reason {mode === 'exempt' ? '' : '(optional)'}
                </FieldLabel>
                <Textarea
                  id="runner-override-note"
                  rows={2}
                  placeholder="Why this rider is on a different rate"
                  value={note}
                  disabled={isSubmitting}
                  onChange={(e) => setNote(e.target.value)}
                />
                <FieldDescription>
                  Stored on the override and in the audit log, with your name and the time.
                </FieldDescription>
              </Field>

              {error && <FieldError errors={[{ message: error }]} />}
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="runner-override-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Set override
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

// ---------------------------------------------------------------------------

export function RunnerAssignPlanDialog({
  runnerId,
  runnerName,
  money,
  plans,
  open,
  onOpenChange,
}: RunnerBillingDialogProps) {
  const [planId, setPlanId] = React.useState('');
  const [status, setStatus] = React.useState('active');
  const [periodEnd, setPeriodEnd] = React.useState('');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!open) return;
    setPlanId(money?.plan_id ?? plans[0]?.id ?? '');
    setStatus('active');
    setPeriodEnd('');
    setNote('');
    setError(null);
  }, [open, money, plans]);

  const picked = plans.find((p) => p.id === planId);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!planId) {
      setError('Pick a plan.');
      return;
    }
    startTransition(async () => {
      const result = await setRunnerSubscription({
        runnerId,
        planId,
        status: status as 'active',
        periodEnd: periodEnd ? `${periodEnd}T23:59:59+01:00` : undefined,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: "Couldn't assign the plan", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: 'Plan assigned',
        description: `${runnerName} · ${picked?.name ?? ''}`,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Assign a plan</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Puts {runnerName} on a runner plan without them paying for it. The rider is notified and
            the subscription is marked as set by an admin.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="runner-plan-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="runner-plan">Plan</FieldLabel>
                <Select value={planId} onValueChange={setPlanId} disabled={isSubmitting}>
                  <SelectTrigger id="runner-plan" className="w-full">
                    <SelectValue placeholder="Pick a runner plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} · {formatNaira(p.price_kobo)}/{p.interval}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {picked && (
                  <FieldDescription>
                    {picked.commission_pct ?? 0}% commission
                    {picked.commission_max_kobo != null
                      ? `, capped at ${formatNaira(picked.commission_max_kobo)}`
                      : ''}{' '}
                    · {(picked.payout_speed ?? 'next_day').replace('_', ' ')} payouts · dispatch
                    boost {picked.dispatch_boost ?? 0}
                  </FieldDescription>
                )}
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="runner-plan-status">Status</FieldLabel>
                  <Select value={status} onValueChange={setStatus} disabled={isSubmitting}>
                    <SelectTrigger id="runner-plan-status" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="trialing">Trialing</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="runner-plan-end">Ends (optional)</FieldLabel>
                  <Input
                    id="runner-plan-end"
                    type="date"
                    value={periodEnd}
                    disabled={isSubmitting}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                  />
                  <FieldDescription>Blank means one full interval from now.</FieldDescription>
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="runner-plan-note">Note (optional)</FieldLabel>
                <Textarea
                  id="runner-plan-note"
                  rows={2}
                  value={note}
                  disabled={isSubmitting}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>

              {error && <FieldError errors={[{ message: error }]} />}
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="runner-plan-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Assign plan
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

// ---------------------------------------------------------------------------

export function RunnerExtendPlanDialog({
  runnerId,
  runnerName,
  open,
  onOpenChange,
}: {
  runnerId: string;
  runnerName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [days, setDays] = React.useState('30');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setDays('30');
      setNote('');
      setError(null);
    }
  }, [open]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const n = Number(days);
    if (!Number.isInteger(n) || n === 0) {
      setError('Enter a whole number of days. Negative shortens the period.');
      return;
    }
    startTransition(async () => {
      const result = await extendRunnerSubscription({
        runnerId,
        days: n,
        note: note.trim() || undefined,
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: "Couldn't extend", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: n > 0 ? 'Plan extended' : 'Plan shortened',
        description: `${runnerName} · ${Math.abs(n)} days`,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Extend the plan</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Moves {runnerName}&rsquo;s end date. A lapsed plan whose new end is in the future goes
            back to active.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="runner-extend-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="runner-extend-days">Days</FieldLabel>
                <Input
                  id="runner-extend-days"
                  type="number"
                  step="1"
                  value={days}
                  disabled={isSubmitting}
                  onChange={(e) => setDays(e.target.value)}
                />
                <FieldDescription>Negative shortens the period.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="runner-extend-note">Note (optional)</FieldLabel>
                <Textarea
                  id="runner-extend-note"
                  rows={2}
                  value={note}
                  disabled={isSubmitting}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
              {error && <FieldError errors={[{ message: error }]} />}
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="runner-extend-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            Apply
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
