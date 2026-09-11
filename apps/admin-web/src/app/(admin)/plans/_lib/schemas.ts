import { z } from 'zod';

const codePattern = /^[a-z][a-z0-9_-]{1,40}$/;

export const planFormSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .min(2, 'Code is required')
    .max(41)
    .regex(codePattern, 'Lowercase letters, numbers, - and _ only, starting with a letter'),
  name: z.string().trim().min(1, 'Name is required').max(60, 'Keep it under 60 characters'),
  description: z.string().trim().max(280).optional().or(z.literal('')),
  priceNaira: z.number().min(0, 'Cannot be negative'),
  interval: z.enum(['month', 'year']),
  trialDays: z.number().int().min(0).max(365),
  features: z.array(z.string()),
  commissionPct: z.number().min(0).max(100).optional(),
  isActive: z.boolean(),
  // Chosen on create, frozen on edit. A plan with subscribers cannot change
  // sides at all (`billing__freeze_plan_audience`), and the features checklist
  // and the runner-only fields below are both scoped by it.
  audience: z.enum(['vendor', 'runner']),

  // Runner-only. `commission_max_kobo` is the cap that makes "Errand never takes
  // more than \u20a6200 from one trip" true; `dispatch_boost` is bounded at 2 by the
  // table's own check constraint, because the gap between two grades is 10 and a
  // plan must never be able to cross it (ADR-004). The form refuses above 2 as
  // well, so an operator is told why rather than shown a Postgres error.
  commissionMaxNaira: z.number().min(0).optional(),
  payoutSpeed: z.enum(['next_day', 'same_day', 'instant']).optional(),
  payoutFeeNaira: z.number().min(0).optional(),
  dispatchBoost: z.number().int().min(0).max(2).optional(),
});

export type PlanFormValues = z.infer<typeof planFormSchema>;

/** RPC payload for `admin_upsert_plan(_payload)`. */
export function toPlanPayload(v: PlanFormValues) {
  return {
    id: v.id,
    code: v.code.trim(),
    name: v.name.trim(),
    description: v.description?.trim() || null,
    price_kobo: Math.round(v.priceNaira * 100),
    interval: v.interval,
    trial_days: v.trialDays,
    features: v.features,
    commission_pct: v.commissionPct ?? null,
    is_active: v.isActive,
    audience: v.audience,
    // Only sent for a runner plan. A vendor plan has no cap, no payout speed and
    // no dispatch boost, and writing defaults onto one would put numbers in the
    // table that no vendor surface reads and every reviewer would have to ask
    // about.
    ...(v.audience === 'runner'
      ? {
          commission_max_kobo:
            v.commissionMaxNaira != null ? Math.round(v.commissionMaxNaira * 100) : null,
          payout_speed: v.payoutSpeed ?? 'next_day',
          payout_fee_kobo: Math.round((v.payoutFeeNaira ?? 0) * 100),
          dispatch_boost: v.dispatchBoost ?? 0,
        }
      : {}),
  };
}
