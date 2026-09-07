import { z } from 'zod';
import {
  INVENTORY_UNITS,
  MENU_SECTIONS,
  type InventoryUnit,
  type MenuItemKind,
  type MenuSection,
} from './types';

const optionalText = z.string().trim().optional().or(z.literal(''));

export const menuItemFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    kind: z.enum(['menu', 'inventory']),
    vendor_id: z.string().uuid({ message: 'Pick a vendor' }),
    name: z.string().trim().min(1, 'Name is required').max(120, 'Keep it under 120 characters'),
    name_ig: optionalText,
    description: z
      .string()
      .trim()
      .max(500, 'Keep it under 500 characters')
      .optional()
      .or(z.literal('')),
    price_naira: z
      .string()
      .trim()
      .min(1, 'Price is required')
      .refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0, 'Must be a positive number'),
    is_available: z.boolean(),
    image_url: optionalText,
    // menu-only
    section: z.enum(MENU_SECTIONS as [MenuSection, ...MenuSection[]]).optional(),
    is_popular: z.boolean().optional(),
    is_spicy: z.boolean().optional(),
    is_new: z.boolean().optional(),
    display_order: optionalText,
    // inventory-only
    unit: z.enum(INVENTORY_UNITS as [InventoryUnit, ...InventoryUnit[]]).optional(),
    stock_qty: optionalText,
    low_stock_threshold: optionalText,
    category_tag: optionalText,
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'inventory' && !v.id && !v.unit) {
      ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Pick a unit' });
    }
  });

export type MenuItemFormValues = z.infer<typeof menuItemFormSchema>;

function numOrUndefined(v: string | undefined): number | undefined {
  if (!v || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

/** `admin_upsert_menu_item` payload. `undefined` keys are dropped by `JSON.stringify`,
 * matching the RPC's `_payload ? 'key'` presence checks — omit means "don't touch". */
export function toMenuItemPayload(v: MenuItemFormValues) {
  const base = {
    id: v.id,
    kind: v.kind,
    vendor_id: v.vendor_id,
    name: v.name.trim(),
    name_ig: v.name_ig?.trim() || undefined,
    description: v.description?.trim() || undefined,
    price_kobo: Math.round(Number(v.price_naira) * 100),
    is_available: v.is_available,
    image_url: v.image_url?.trim() || undefined,
  };
  if (v.kind === 'menu') {
    return {
      ...base,
      section: v.section,
      is_popular: v.is_popular ?? false,
      is_spicy: v.is_spicy ?? false,
      is_new: v.is_new ?? false,
      display_order: numOrUndefined(v.display_order),
    };
  }
  return {
    ...base,
    unit: v.unit,
    stock_qty: numOrUndefined(v.stock_qty),
    low_stock_threshold: numOrUndefined(v.low_stock_threshold),
    category_tag: v.category_tag?.trim() || undefined,
  };
}

export function defaultMenuItemFormValues(
  kind: MenuItemKind,
  vendorId?: string,
): MenuItemFormValues {
  return {
    kind,
    vendor_id: vendorId ?? '',
    name: '',
    name_ig: '',
    description: '',
    price_naira: '',
    is_available: true,
    image_url: '',
    section: 'main',
    is_popular: false,
    is_spicy: false,
    is_new: false,
    display_order: '',
    unit: 'piece',
    stock_qty: '',
    low_stock_threshold: '5',
    category_tag: '',
  };
}
