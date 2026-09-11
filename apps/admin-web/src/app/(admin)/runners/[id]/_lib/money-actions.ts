'use server';

/**
 * Runner money control — the mirror of what an admin can already do to a vendor.
 *
 * Every write here is an audited `admin_*` RPC (non-negotiable #3). Nothing in
 * this file touches a table directly, and nothing computes a rate, a grade or a
 * debt balance in TypeScript: the RPC decides, writes its own audit row, and
 * hands back the resolved state the page re-renders from.
 */
import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';

const paths = (runnerId: string) => ['/runners', `/runners/${runnerId}`, '/revenue', '/dispatch'];

// ---------------------------------------------------------------------------
// Billing tab
// ---------------------------------------------------------------------------

const overrideSchema = z.object({
  runnerId: z.string().uuid(),
  mode: z.enum(['platform_pct', 'subscription', 'exempt']),
  customFeePct: z.number().min(0).max(100).optional(),
  customMaxKobo: z.number().int().min(0).optional(),
  planId: z.string().uuid().optional(),
  note: z.string().trim().max(280).optional(),
});

export const setRunnerBillingOverride = adminAction(
  'runner.billing.override_set',
  async (sb, input: z.infer<typeof overrideSchema>) =>
    unwrap(
      await sb.rpc('admin_set_runner_billing_override', {
        _runner_id: input.runnerId,
        _mode: input.mode,
        _custom_fee_pct: input.customFeePct,
        _custom_max_kobo: input.customMaxKobo,
        _plan_id: input.planId,
        _note: input.note || undefined,
      }),
    ),
  { schema: overrideSchema, revalidate: (i) => paths(i.runnerId) },
);

const clearOverrideSchema = z.object({ runnerId: z.string().uuid() });

export const clearRunnerBillingOverride = adminAction(
  'runner.billing.override_clear',
  async (sb, input: z.infer<typeof clearOverrideSchema>) =>
    unwrap(
      await sb.rpc('admin_set_runner_billing_override', {
        _runner_id: input.runnerId,
      }),
    ),
  { schema: clearOverrideSchema, revalidate: (i) => paths(i.runnerId) },
);

const setSubscriptionSchema = z.object({
  runnerId: z.string().uuid(),
  planId: z.string().uuid(),
  status: z
    .enum(['trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired'])
    .optional(),
  periodEnd: z.string().optional(),
  note: z.string().trim().max(280).optional(),
});

export const setRunnerSubscription = adminAction(
  'runner.subscription.set',
  async (sb, input: z.infer<typeof setSubscriptionSchema>) =>
    unwrap(
      await sb.rpc('admin_set_runner_subscription', {
        _runner_id: input.runnerId,
        _plan_id: input.planId,
        _status: input.status,
        _period_end: input.periodEnd || undefined,
        _note: input.note || undefined,
      }),
    ),
  { schema: setSubscriptionSchema, revalidate: (i) => paths(i.runnerId) },
);

const extendSchema = z.object({
  runnerId: z.string().uuid(),
  days: z
    .number()
    .int()
    .min(-365)
    .max(3650)
    .refine((n) => n !== 0, 'Cannot be zero'),
  note: z.string().trim().max(280).optional(),
});

export const extendRunnerSubscription = adminAction(
  'runner.subscription.extend',
  async (sb, input: z.infer<typeof extendSchema>) =>
    unwrap(
      await sb.rpc('admin_extend_runner_subscription', {
        _runner_id: input.runnerId,
        _days: input.days,
        _note: input.note || undefined,
      }),
    ),
  { schema: extendSchema, revalidate: (i) => paths(i.runnerId) },
);

const featureSchema = z.object({
  runnerId: z.string().uuid(),
  feature: z.string().min(1),
  /** `null` clears the override and hands the feature back to the plan. */
  enabled: z.boolean().nullable(),
  note: z.string().trim().max(280).optional(),
});

export const setRunnerFeature = adminAction(
  'runner.feature.set',
  async (sb, input: z.infer<typeof featureSchema>) =>
    unwrap(
      await sb.rpc('admin_set_runner_feature', {
        _runner_id: input.runnerId,
        _feature: input.feature,
        _enabled: input.enabled ?? undefined,
        _note: input.note || undefined,
      }),
    ),
  { schema: featureSchema, revalidate: (i) => paths(i.runnerId) },
);

// ---------------------------------------------------------------------------
// Debt tab — Emeka's RPCs (20260911000005)
// ---------------------------------------------------------------------------

const writeOffSchema = z.object({
  runnerId: z.string().uuid(),
  amountKobo: z.number().int().positive(),
  reason: z.string().trim().min(3, 'A write-off needs a reason').max(280),
});

export const writeOffRunnerDebt = adminAction(
  'runner.debt.write_off',
  async (sb, input: z.infer<typeof writeOffSchema>) =>
    unwrap(
      await sb.rpc('admin_write_off_runner_debt', {
        _runner_id: input.runnerId,
        _amount_kobo: input.amountKobo,
        _reason: input.reason,
      }),
    ),
  { schema: writeOffSchema, revalidate: (i) => [...paths(i.runnerId), '/wallet-recon'] },
);

const cashEligibleSchema = z.object({
  runnerId: z.string().uuid(),
  eligible: z.boolean(),
  note: z.string().trim().max(280).optional(),
});

export const setRunnerCashEligible = adminAction(
  'runner.cash.set_eligible',
  async (sb, input: z.infer<typeof cashEligibleSchema>) =>
    unwrap(
      await sb.rpc('admin_set_runner_cash_eligible', {
        _runner_id: input.runnerId,
        _eligible: input.eligible,
        _note: input.note || undefined,
      }),
    ),
  { schema: cashEligibleSchema, revalidate: (i) => paths(i.runnerId) },
);

// ---------------------------------------------------------------------------
// Performance tab — Ngozi's RPCs (20260911000006), plus the recompute wrapper
// this slice added so an admin can see the earned grade before overriding it.
// ---------------------------------------------------------------------------

const gradeSchema = z.object({
  runnerId: z.string().uuid(),
  grade: z.enum(['bronze', 'silver', 'gold', 'platinum']),
  note: z.string().trim().min(3, 'A grade override needs a reason').max(280),
  /** ISO date. Absent means the override never expires until it is cleared. */
  until: z.string().optional(),
});

export const setRunnerGrade = adminAction(
  'runner.grade.override',
  async (sb, input: z.infer<typeof gradeSchema>) =>
    unwrap(
      await sb.rpc('admin_set_runner_grade', {
        _runner_id: input.runnerId,
        _grade: input.grade,
        _note: input.note,
        // A date with no time means midnight Lagos; send the end of that day so
        // "until 30 Sept" means through the 30th, which is what an operator
        // picking a date on a calendar means by it.
        _until: input.until ? `${input.until}T23:59:59+01:00` : undefined,
      }),
    ),
  { schema: gradeSchema, revalidate: (i) => paths(i.runnerId) },
);

const clearGradeSchema = z.object({
  runnerId: z.string().uuid(),
  note: z.string().trim().max(280).optional(),
});

export const clearRunnerGradeOverride = adminAction(
  'runner.grade.override_clear',
  async (sb, input: z.infer<typeof clearGradeSchema>) =>
    unwrap(
      await sb.rpc('admin_clear_runner_grade_override', {
        _runner_id: input.runnerId,
        _note: input.note || undefined,
      }),
    ),
  { schema: clearGradeSchema, revalidate: (i) => paths(i.runnerId) },
);

const recomputeSchema = z.object({ runnerId: z.string().uuid() });

export const recomputeRunnerScore = adminAction(
  'runner.score.recompute',
  async (sb, input: z.infer<typeof recomputeSchema>) =>
    unwrap(await sb.rpc('admin_recompute_runner_score', { _runner_id: input.runnerId })),
  { schema: recomputeSchema, revalidate: (i) => paths(i.runnerId) },
);
