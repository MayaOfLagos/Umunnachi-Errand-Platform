'use server';

/**
 * Inventory actions — the only way `/inventory` writes anything. Every mutation goes
 * through `vendorAction` (feature: 'inventory') onto the catalogue RPCs
 * (`vendor_upsert_inventory_item`, `vendor_set_menu_availability`, `vendor_delete_menu_item`,
 * `vendor_adjust_stock`), which audit themselves (08-FINDINGS.md, Obi 03:20 / 08:20 — kind
 * = 'inventory' throughout; `vendor_adjust_stock` refuses to go below zero and a trigger
 * flips availability at zero, which is where the availability switch's optimistic rollback
 * comes from: turning a zero-stock item back on raises `out_of_stock`).
 */
import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import type { Json } from '@/lib/rpc';

const unitSchema = z.enum([
  'piece',
  'paint',
  'custard',
  'bottle',
  'tuber',
  'basket',
  'bag',
  'kg',
  'gram',
  'litre',
  'pack',
  'crate',
  'bunch',
  'roll',
  'tin',
]);

const upsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Give the item a name').max(80, 'Keep it under 80 characters'),
  description: z.string().trim().max(500).optional(),
  category_tag: z.string().trim().max(60).optional(),
  unit: unitSchema,
  price_kobo: z
    .number({ invalid_type_error: 'Enter a price' })
    .int()
    .positive('Enter a price above ₦0'),
  stock_qty: z.number({ invalid_type_error: 'Enter a stock count' }).int().min(0),
  low_stock_threshold: z.number().int().min(0),
  is_available: z.boolean(),
  image_path: z.string().nullable(),
});

export const upsertInventoryItem = vendorAction(
  'inventory.upsert',
  async (sb, input: z.infer<typeof upsertSchema>) =>
    unwrap(
      await sb.rpc('vendor_upsert_inventory_item', {
        _payload: {
          ...(input.id ? { id: input.id } : {}),
          name: input.name,
          description: input.description?.trim() || null,
          category_tag: input.category_tag?.trim() || null,
          unit: input.unit,
          price_kobo: input.price_kobo,
          stock_qty: input.stock_qty,
          low_stock_threshold: input.low_stock_threshold,
          is_available: input.is_available,
          image_path: input.image_path,
        } as Json,
      }),
    ),
  { schema: upsertSchema, feature: 'inventory', revalidate: ['/inventory'] },
);

const availabilitySchema = z.object({ id: z.string().uuid(), available: z.boolean() });

export const setInventoryAvailability = vendorAction(
  'inventory.availability',
  async (sb, input: z.infer<typeof availabilitySchema>) =>
    unwrap(
      await sb.rpc('vendor_set_menu_availability', {
        _id: input.id,
        _available: input.available,
        _kind: 'inventory',
      }),
    ),
  { schema: availabilitySchema, feature: 'inventory', revalidate: ['/inventory'] },
);

const deleteSchema = z.object({ id: z.string().uuid() });

export const deleteInventoryItem = vendorAction(
  'inventory.delete',
  async (sb, input: z.infer<typeof deleteSchema>) =>
    unwrap(await sb.rpc('vendor_delete_menu_item', { _id: input.id, _kind: 'inventory' })),
  { schema: deleteSchema, feature: 'inventory', revalidate: ['/inventory'] },
);

const adjustSchema = z.object({
  id: z.string().uuid(),
  delta: z
    .number()
    .int()
    .refine((n) => n !== 0, 'Enter an amount other than zero'),
  reason: z.string().trim().max(300).optional(),
  type: z.enum(['restock', 'sale', 'waste', 'adjustment', 'return']).optional(),
});

export const adjustStock = vendorAction(
  'inventory.stock_adjusted',
  async (sb, input: z.infer<typeof adjustSchema>) =>
    unwrap(
      await sb.rpc('vendor_adjust_stock', {
        _id: input.id,
        _delta: input.delta,
        ...(input.reason ? { _reason: input.reason } : {}),
        ...(input.type ? { _type: input.type } : {}),
      }),
    ),
  { schema: adjustSchema, feature: 'inventory', revalidate: ['/inventory'] },
);
