import { z } from 'zod';
import { VENDOR_CATEGORIES, type VendorCategory } from '@/components/commerce/types';

const uuid = z.string().uuid();
const optionalUuid = z.union([uuid, z.literal('')]).optional();
const optionalText = z.string().trim().optional().or(z.literal(''));

const latSchema = z
  .string()
  .trim()
  .min(1, 'Latitude is required')
  .refine((v) => !Number.isNaN(Number(v)) && Number(v) >= -90 && Number(v) <= 90, {
    message: 'Must be between -90 and 90',
  });

const lngSchema = z
  .string()
  .trim()
  .min(1, 'Longitude is required')
  .refine((v) => !Number.isNaN(Number(v)) && Number(v) >= -180 && Number(v) <= 180, {
    message: 'Must be between -180 and 180',
  });

/** Optional, but when present must be a positive number — a blank/garbage value must
 * never silently reach the RPC as `NaN` (which `JSON.stringify` turns into `null`,
 * quietly clearing the vendor's minimum order). */
const optionalPositiveNumber = z
  .string()
  .trim()
  .optional()
  .or(z.literal(''))
  .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) > 0), {
    message: 'Must be a positive number',
  });

/**
 * One form for create and edit. `id` present = edit (owner/status are not sent to
 * `admin_update_vendor`, but the field stays visible, disabled, for context).
 */
export const vendorFormSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Name is required').max(120, 'Keep it under 120 characters'),
  owner_id: z.string().uuid({ message: 'Pick an owner' }),
  category: z.enum(VENDOR_CATEGORIES as [VendorCategory, ...VendorCategory[]], {
    message: 'Pick a category',
  }),
  market_id: optionalUuid,
  village_id: optionalUuid,
  lat: latSchema,
  lng: lngSchema,
  phone: optionalText,
  tagline: z.string().trim().max(140, 'Keep it under 140 characters').optional().or(z.literal('')),
  opens_at: optionalText,
  closes_at: optionalText,
  min_order_naira: optionalPositiveNumber,
});

export type VendorFormValues = z.infer<typeof vendorFormSchema>;

function trimOrUndefined(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

/** `admin_create_vendor` payload — every field the RPC accepts. */
export function toCreatePayload(v: VendorFormValues) {
  return {
    name: v.name.trim(),
    owner_id: v.owner_id,
    category: v.category,
    market_id: trimOrUndefined(v.market_id) ?? null,
    village_id: trimOrUndefined(v.village_id) ?? null,
    lat: Number(v.lat),
    lng: Number(v.lng),
    phone: trimOrUndefined(v.phone) ?? null,
    tagline: trimOrUndefined(v.tagline) ?? null,
    opens_at: trimOrUndefined(v.opens_at) ?? null,
    closes_at: trimOrUndefined(v.closes_at) ?? null,
    min_order_kobo: v.min_order_naira ? Math.round(Number(v.min_order_naira) * 100) : undefined,
  };
}

/** `admin_update_vendor` payload — no `owner_id`/`status`; every other key always present
 * (jsonb-key presence is how the RPC decides what to touch, and the form always knows). */
export function toUpdatePayload(v: VendorFormValues) {
  return {
    name: v.name.trim(),
    category: v.category,
    market_id: trimOrUndefined(v.market_id) ?? null,
    village_id: trimOrUndefined(v.village_id) ?? null,
    lat: Number(v.lat),
    lng: Number(v.lng),
    phone: trimOrUndefined(v.phone) ?? null,
    tagline: trimOrUndefined(v.tagline) ?? null,
    opens_at: trimOrUndefined(v.opens_at) ?? null,
    closes_at: trimOrUndefined(v.closes_at) ?? null,
    min_order_kobo: v.min_order_naira ? Math.round(Number(v.min_order_naira) * 100) : undefined,
  };
}

export const vendorStatusReasonSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(3, 'Say why — it lands in the audit log'),
});

export const vendorCommissionSchema = z.object({
  id: z.string().uuid(),
  /** Empty string = clear the override (platform default). */
  pct: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0 && Number(v) <= 100), {
      message: 'Must be between 0 and 100',
    }),
});
