import { z } from 'zod';
import { KYC_FIELD_TYPES } from '@/components/vendor-admin/_lib/labels';

const keyPattern = /^[a-z][a-z0-9_]{1,60}$/;

export const optionSchema = z.object({
  value: z.string().trim().min(1, 'Value is required'),
  label: z.string().trim().min(1, 'Label is required'),
});

export const requirementFormSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2, 'Key is required')
    .max(61)
    .regex(keyPattern, 'Lowercase letters, numbers and underscores, starting with a letter'),
  label: z.string().trim().min(1, 'Label is required').max(80),
  help: z.string().trim().max(280).optional().or(z.literal('')),
  type: z.enum(KYC_FIELD_TYPES as [string, ...string[]]),
  options: z.array(optionSchema),
  required: z.boolean(),
  isActive: z.boolean(),
});

export type RequirementFormValues = z.infer<typeof requirementFormSchema>;

/** RPC payload for `admin_upsert_kyc_requirement(_payload)` — `key` is the upsert identity. */
export function toRequirementPayload(v: RequirementFormValues) {
  return {
    key: v.key.trim(),
    label: v.label.trim(),
    help: v.help?.trim() || null,
    type: v.type,
    options: v.type === 'select' && v.options.length > 0 ? v.options : null,
    required: v.required,
    is_active: v.isActive,
  };
}
