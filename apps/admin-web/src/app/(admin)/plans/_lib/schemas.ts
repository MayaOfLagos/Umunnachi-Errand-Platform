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
  // Carried through the form rather than editable here: a plan with subscribers
  // cannot change sides at all (billing__freeze_plan_audience), and the features
  // checklist is scoped by it. Creating a runner plan from this dialog is Uche's
  // slice; this is what stops an edit of one silently turning it into a vendor plan.
  audience: z.enum(['vendor', 'runner']),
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
  };
}
