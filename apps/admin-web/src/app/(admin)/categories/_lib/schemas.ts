import { z } from 'zod';
import { VENDOR_CATEGORIES, type VendorCategory } from '@/components/commerce/types';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const categoryFormSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Name is required').max(60, 'Keep it under 60 characters'),
  slug: z
    .string()
    .trim()
    .min(1, 'Slug is required')
    .max(60)
    .regex(slugPattern, 'Lowercase letters, numbers and hyphens only'),
  description: z
    .string()
    .trim()
    .max(280, 'Keep it under 280 characters')
    .optional()
    .or(z.literal('')),
  icon: z.string().trim().min(1, 'Pick an icon'),
  vendor_category: z
    .union([z.enum(VENDOR_CATEGORIES as [VendorCategory, ...VendorCategory[]]), z.literal('')])
    .optional(),
  is_enabled: z.boolean(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export function toCategoryPayload(v: CategoryFormValues) {
  return {
    id: v.id,
    name: v.name.trim(),
    slug: v.slug.trim(),
    description: v.description?.trim() || null,
    icon: v.icon,
    vendor_category: v.vendor_category || null,
    is_enabled: v.is_enabled,
  };
}

/** "Fresh Produce & More" → "fresh-produce-more". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
